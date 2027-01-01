#!/bin/bash
# Checks that the Docker install works: the image builds, the app gets healthy without running as
# root, the app can write backups, a password can be reset and 2FA turned off inside the container,
# the database outlives a rebuilt container, and /health answers the way compose.yaml (through Caddy),
# compose.no-caddy.yaml and compose.proxy-network.yaml promise. CI runs it.
#
#     bash docker/smoke-test.sh
#
# It uses a compose project and a network of its own, ignores .env, and deletes both, with their
# volumes, when it ends. It needs port 4766 free.
set -euo pipefail
cd "$(dirname "$0")/.."

export COMPOSE_PROJECT_NAME=ironaut-smoke-test
export PROXY_NETWORK=ironaut-smoke-test-proxy
# What's in the shell could change what's being checked.
unset PUBLISHED_PORT ORIGIN ADDRESS_HEADER XFF_DEPTH BACKUPS_PATH TZ
address=http://127.0.0.1:4766

# What's in the shell beats .env, but .env could still set something this doesn't.
compose() {
	docker compose --env-file /dev/null "$@"
}
plain() {
	compose -f compose.yaml "$@"
}
no_caddy() {
	compose -f compose.yaml -f compose.no-caddy.yaml "$@"
}
proxy_network() {
	compose -f compose.yaml -f compose.proxy-network.yaml "$@"
}
# Something else on the machine may hold ports 80 or 443, so Caddy's HTTPS port goes on one that
# Docker picks. Without !override, Compose would add it to the ports in compose.yaml.
caddy_on_free_port() {
	printf '%s\n' 'services:' '  caddy:' '    ports: !override' "      - '127.0.0.1::443'" |
		compose -f compose.yaml -f - "$@"
}

# Starts the app with one of the functions above, and waits until it's healthy.
start() {
	"$1" up -d --wait --wait-timeout 120 app
}

# When the app first started on this database, as saved in it.
first_started() {
	no_caddy exec -T app node -e '
		const Database = require("better-sqlite3");
		const db = new Database(process.env.DATABASE_PATH, { readonly: true });
		console.log(db.prepare("select created_at from installation").pluck().get());'
}

# The stored password hash of the account that the password reset and 2FA commands are checked on.
password_hash() {
	no_caddy exec -T app node -e '
		const Database = require("better-sqlite3");
		const db = new Database(process.env.DATABASE_PATH, { readonly: true });
		console.log(db.prepare("select password_hash from users where username_key = ?").pluck().get("smoke"));'
}

# How many rows of 2FA data that account has: its authenticator key, then its recovery codes.
two_factor_rows() {
	no_caddy exec -T app node -e '
		const Database = require("better-sqlite3");
		const db = new Database(process.env.DATABASE_PATH, { readonly: true });
		const rows = (table) => db.prepare(`select count(*) from ${table} join users on users.id = user_id where username_key = ?`).pluck().get("smoke");
		console.log(rows("authenticators"), rows("recovery_codes"));'
}

expect() {
	if [ "$2" != "$3" ]; then
		echo "$1: expected '$3', got '$2'" >&2
		exit 1
	fi
}

clean_up() {
	local status=$?
	if [ "$status" -ne 0 ]; then
		echo '--- The check failed. The logs:' >&2
		plain logs app caddy >&2 || true
	fi
	proxy_network down --volumes >/dev/null 2>&1 || true
	plain down --volumes >/dev/null 2>&1 || true
	docker network rm "$PROXY_NETWORK" >/dev/null 2>&1 || true
}
trap clean_up EXIT

echo '--- Build the image'
plain build app

echo "--- The image has no .git, and the app has the commit's hash"
docker run --rm "${COMPOSE_PROJECT_NAME}-app" sh -c 'test ! -e /app/.git'
# In a worktree or a zip download there's no commit the build can read.
if [ -d .git ]; then
	commit=$(git rev-parse HEAD)
	docker run --rm "${COMPOSE_PROJECT_NAME}-app" grep -rqF "$commit" /app/build
fi

echo '--- With compose.no-caddy.yaml: it gets healthy and answers on 127.0.0.1'
start no_caddy
expect '/health on 127.0.0.1' "$(curl --fail --silent --show-error --max-time 10 "$address/health")" ok

echo "--- The app doesn't run as root"
# Process 1 is the app itself, which could differ from the user `exec` runs as.
user=$(no_caddy exec -T app stat -c %u /proc/1)
if [ "$user" = 0 ]; then
	echo 'The app runs as root' >&2
	exit 1
fi

echo '--- The app can write to the backups volume'
# The app writes this file at startup. It only logs an error if it can't, and stays healthy.
no_caddy exec -T app test -s /backups/next-nightly-due.txt

echo '--- The password reset command sets a new password'
# The account only needs to exist, so its hash is a placeholder.
no_caddy exec -T app node -e '
	const Database = require("better-sqlite3");
	const db = new Database(process.env.DATABASE_PATH);
	db.prepare("insert into users (username, username_key, role, password_hash, created_at) values (?, ?, ?, ?, ?)")
		.run("smoke", "smoke", "member", "old hash", Date.now());'
echo 'a new password for the smoke test' | no_caddy exec -T app node scripts/reset-password.ts smoke
# Assigned first, because a command that fails inside `if [ ... ]` doesn't stop the script.
hash=$(password_hash)
if [ "$hash" = 'old hash' ]; then
	echo "The password reset didn't change the stored hash" >&2
	exit 1
fi

echo '--- The command that turns 2FA off deletes the key and the recovery codes'
# Nothing reads the key or the code here, so they're placeholders.
no_caddy exec -T app node -e '
	const Database = require("better-sqlite3");
	const db = new Database(process.env.DATABASE_PATH);
	const id = db.prepare("select id from users where username_key = ?").pluck().get("smoke");
	db.prepare("insert into authenticators (user_id, key, created_at, enabled_at) values (?, ?, ?, ?)")
		.run(id, "a key", Date.now(), Date.now());
	db.prepare("insert into recovery_codes (user_id, code_hash) values (?, ?)").run(id, "a code hash");'
no_caddy exec -T app node scripts/turn-off-2fa.ts smoke
# The command also succeeds if 2FA was already off, so look at what's left.
rows=$(two_factor_rows)
expect 'Rows in authenticators and recovery_codes' "$rows" '0 0'

echo '--- Rebuild the image and replace the container: the database is still there'
before=$(first_started)
no_caddy down
plain build --no-cache app
start no_caddy
expect 'When the app first started' "$(first_started)" "$before"
no_caddy down

echo '--- With Caddy: /health answers on https://localhost'
# For localhost, Caddy signs a certificate itself instead of asking Let's Encrypt for one.
DOMAIN=localhost caddy_on_free_port up -d --wait --wait-timeout 120
published=$(DOMAIN=localhost caddy_on_free_port port caddy 443)
# curl doesn't trust that certificate, hence --insecure. Caddy may not be listening yet, so retry.
# The body is checked because Caddy answers 200 with nothing if it has nowhere to send a request.
# The URL says localhost, as Caddy picks the site and certificate by name. The port is IPv4 only.
expect '/health through Caddy' "$(curl --fail --silent --show-error --insecure --max-time 10 \
	--retry 30 --retry-delay 1 --retry-all-errors --ipv4 "https://localhost:${published##*:}/health")" ok
# Only compose.yaml counts Caddy as a service, so remove it before using the other files.
plain down

echo '--- With compose.proxy-network.yaml: it answers as ironaut:4766 on the other network'
docker network create "$PROXY_NETWORK" >/dev/null
start proxy_network
# The app's own image has Node, so it can do the asking from a second container.
docker run --rm --network "$PROXY_NETWORK" "${COMPOSE_PROJECT_NAME}-app" node -e \
	"fetch('http://ironaut:4766/health', { signal: AbortSignal.timeout(10000) }).then((r) => process.exit(r.ok ? 0 : 1), (e) => { console.error(e); process.exit(1); })"

echo '--- The Docker install works'
