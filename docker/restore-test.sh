#!/bin/bash
# Checks two things that docs/guide/backups.md tells self-hosters to do: "Move to another server",
# which ends in "Restore a backup", and "Undo an upgrade" for an upgrade that made no backup. It runs
# the guide's `docker compose` commands as written, so change them here when you change them there.
# CI runs it.
#
#     bash docker/restore-test.sh
#
# Two compose projects stand in for the old and new servers, each with volumes of its own and a copy
# of this checkout. It ignores .env, deletes everything it made when it ends, and needs port 4766 free.
set -euo pipefail
cd "$(dirname "$0")/.."
checkout=$PWD
# So that `docker compose exec` and `run` never wait for someone to type. In a terminal, `exec` then
# needs the `-T` that the guide's commands don't have.
exec </dev/null

# What's in the shell could change what's being checked.
unset COMPOSE_FILE COMPOSE_PROFILES COMPOSE_ENV_FILES DOMAIN PROXY_NETWORK
unset PUBLISHED_PORT ORIGIN ADDRESS_HEADER XFF_DEPTH BACKUPS_PATH TZ

address=http://127.0.0.1:4766
# With ORIGIN unset the app takes it that it's served over HTTPS, and refuses a form from elsewhere.
origin=https://127.0.0.1:4766
username=restore
password='a password for the restore test'

work=$(mktemp -d)
old_server=$work/old
new_server=$work/new

# Points `docker compose` at one server: its folder and its project.
on_server() {
	cd "$work/$1"
	export COMPOSE_PROJECT_NAME="ironaut-restore-test-$1"
}

# Puts this checkout in a server's folder, as `git clone` would, but with uncommitted changes too.
get_the_code() {
	mkdir "$1"
	git -C "$checkout" ls-files -z --cached --others --exclude-standard |
		tar -C "$checkout" --null --files-from=- -cf - | tar -xpf - -C "$1"
	cp "$1/.env.example" "$1/.env"
}

fail() {
	echo "$1" >&2
	exit 1
}

expect() {
	[ "$2" = "$3" ] || fail "$1: expected '$3', got '$2'"
}

wait_until_healthy() {
	local container health
	for _ in $(seq 120); do
		container=$(docker compose ps --quiet app)
		health=$([ -z "$container" ] || docker inspect --format '{{.State.Health.Status}}' "$container")
		if [ "$health" = healthy ]; then
			expect '/health' "$(curl --fail --silent --show-error --max-time 10 "$address/health")" ok
			return
		fi
		sleep 1
	done
	fail "The app didn't get healthy"
}

# Runs JavaScript in the app's container, with `db` open on its database.
in_database() {
	docker compose exec -T app node -e "
		const db = new (require('better-sqlite3'))(process.env.DATABASE_PATH);
		$1"
}

# Every row of some tables, one row to a line, to compare.
rows_of() {
	in_database "
		for (const table of '$*'.split(' '))
			for (const row of db.prepare('select * from ' + table + ' order by 1, 2, 3').all())
				console.log(table, JSON.stringify(row));"
}
history_tables='workout_sessions workout_sets workout_set_versions'

# A request to the app, as whoever last signed in.
request() {
	curl --fail-with-body --silent --show-error --max-time 30 \
		--header "Origin: $origin" --header "Cookie: $cookie" "$@"
}
cookie=

# Posts one of the app's forms, and prints what its action answered.
submit() {
	request --header 'Accept: application/json' --header 'x-sveltekit-action: true' "$@"
}

# Posts a form that starts a session, and keeps the session's cookie. curl won't keep a Secure cookie
# from an http:// address, so this reads it from the reply.
start_session() {
	local reply
	cookie=
	reply=$(submit --dump-header "$work/headers" "$@")
	cookie=$(sed -n 's/^set-cookie: \(__Host-session=[^;]*\).*/\1/Ip' "$work/headers")
	[ -n "$cookie" ] || fail "No session was started: $reply"
	expect 'The account that is signed in' \
		"$(request "$address/api/v1/setups/current" | grep -c '"revision"')" 1
}

sign_in() {
	start_session --data-urlencode "login=$username" --data-urlencode "password=$password" \
		"$address/sign-in?/password"
}

# Records a workout of one day with two sets, as the app on a phone would send it.
record_workout() {
	local number=$1 date=$2 day=$3 session set
	session=00000000-0000-4000-8000-00000000000$number
	request --output /dev/null --header 'Content-Type: application/json' "$address/api/v1/sessions" \
		--data "{\"id\":\"$session\",\"date\":\"$date\",\"startedAt\":\"${date}T18:00:00.000Z\",\"setupDay\":\"$day\"}"
	for set in 1 2; do
		request --output /dev/null --header 'Content-Type: application/json' "$address/api/v1/sets" \
			--data "{\"id\":\"00000000-0000-4000-8000-0000000001$number$set\",\"sessionId\":\"$session\",
				\"exercise\":\"bench-press\",\"equipment\":\"barbell\",\"position\":1,\"weightKg\":6$set.5,
				\"fullReps\":8,\"partialReps\":$set,\"restPauseReps\":0,\"isWarmup\":false,
				\"reachedFailure\":true,\"setupRevision\":1,\"completedAt\":\"${date}T18:0$set:00.000Z\"}"
	done
}

clean_up() {
	local status=$? server
	trap - EXIT
	for server in old new; do
		[ -f "$work/$server/.env" ] || continue
		on_server "$server"
		if [ "$status" -ne 0 ]; then
			echo "--- The check failed. The logs of the $server server:" >&2
			docker compose logs app >&2 || true
		fi
		docker compose down --volumes --rmi local >/dev/null 2>&1 || true
	done
	rm -rf "$work"
	exit "$status"
}
trap clean_up EXIT

echo '--- The old server: install, create an account, change the setup and record a workout'
get_the_code "$old_server"
# The settings that move to the new server. Without Caddy, the app is on 127.0.0.1:4766.
echo 'COMPOSE_FILE=compose.yaml:compose.no-caddy.yaml' >"$old_server/.env"
on_server old
docker compose up -d --build
wait_until_healthy

code=$(docker compose logs app | grep -oE '\b[A-Z0-9]{6}(-[A-Z0-9]{6}){3}\b' | tail -n 1)
start_session --data-urlencode "code=$code" --data-urlencode "username=$username" \
	--data-urlencode "password=$password" "$address/setup"

# A second revision of the setup, made the way a person can: import a changed export and accept it.
request "$address/api/v1/setups/active/export" |
	docker compose exec -T app node -e '
		const file = JSON.parse(require("fs").readFileSync(0));
		file.setup.name = "Changed on the old server";
		console.log(JSON.stringify(file));' >"$work/setup.json"
submit --output /dev/null --form "file=@$work/setup.json" "$address/setups?/import"
proposal=$(in_database 'console.log(db.prepare("select max(id) from setup_proposals").pluck().get());')
submit --output /dev/null --data "proposalId=$proposal" "$address/setups?/accept"
record_workout 1 2026-12-01 push

old_data=$(rows_of setup_revisions $history_tables)
expect 'Setup revisions on the old server' "$(grep -c '^setup_revisions ' <<<"$old_data")" 2
expect 'Sets on the old server' "$(grep -c '^workout_sets ' <<<"$old_data")" 2

echo '--- Move to another server, step 1: get the code on the new server'
get_the_code "$new_server"

echo '--- Step 2: stop the old app and copy its database'
on_server old
docker compose stop app
rm -f move.db
docker compose run --rm --no-deps app rm -f /backups/move.db &&
	docker compose run --rm --no-deps app node -e "new (require('better-sqlite3'))('/data/ironaut.db').exec(\"VACUUM INTO '/backups/move.db'\")" &&
	(umask 077; docker compose run --rm --no-deps -T app cat /backups/move.db > move.db) ||
	{ rm -f move.db; echo "The copy failed. Don't go on until these commands work."; }
[ -s move.db ] || fail "There's no copy of the database to move"

echo '--- Step 4: copy it and the settings to the new server'
# `cp` stands in for `scp`.
cp -p move.db .env "$new_server/"
rm move.db

echo '--- Step 6: build the app on the new server'
on_server new
docker compose build app

echo '--- Step 8: put the copy with the other backups'
BACKUP=move.db
docker compose run --rm --no-deps -T app sh -c "cat > /backups/$BACKUP" < $BACKUP
rm $BACKUP

echo '--- Step 9, Restore a backup: stop the app and list the backups'
docker compose stop app
backups=$(docker compose run --rm --no-deps app ls -l /backups)
echo "$backups"
grep -q "$BACKUP" <<<"$backups" || fail "$BACKUP isn't among the backups"

echo "--- Restore a backup, step 3: there's no database to copy yet"
if output=$(docker compose run --rm --no-deps app sh -c 'cd /data && mkdir before-restore && { cp ironaut.db* before-restore/ || { rm -r before-restore; exit 1; }; }' 2>&1); then
	fail 'A new server already had a database'
fi
echo "$output"
grep -qF "'ironaut.db*': No such file or directory" <<<"$output" ||
	fail "Step 3 failed for another reason than the guide gives"

echo '--- Restore a backup, steps 4 and 5: put the backup in place and start the app'
docker compose run --rm --no-deps app sh -c "cp /backups/$BACKUP /data/restoring.db && rm -f /data/ironaut.db-wal /data/ironaut.db-shm /data/ironaut.db-journal && mv /data/restoring.db /data/ironaut.db"
docker compose up -d
wait_until_healthy
docker compose ps

echo '--- Restore a backup, step 6: sign in and check the data is there'
sign_in
expect 'Setups and workouts on the new server' "$(rows_of setup_revisions $history_tables)" "$old_data"
docker compose exec -T app rm -rf /data/before-restore

echo '--- Move to another server, step 10: delete the copy'
docker compose exec -T app rm /backups/move.db

echo '--- Stand in for an upgrade that changed the setup format'
# An upgrade saves each person's setup as a new revision in the new format, and makes no backup.
# `ironaut/999` will never be a real format, so this version of Ironaut can't read it.
format=$(in_database '
	const setup = db.prepare("select setup from setup_revisions where revision = 2").pluck().get();
	console.log(JSON.parse(setup).schema);')
in_database '
	const latest = db.prepare("select * from setup_revisions order by revision desc limit 1").get();
	const setup = { ...JSON.parse(latest.setup), schema: "ironaut/999" };
	db.prepare("insert into setup_revisions (user_id, revision, setup, created_at) values (?, ?, ?, ?)")
		.run(latest.user_id, latest.revision + 1, JSON.stringify(setup), Date.now());'
record_workout 2 2026-12-03 pull
revisions=$(rows_of setup_revisions)
history=$(rows_of $history_tables)
expect 'Sets after the upgrade' "$(grep -c '^workout_sets ' <<<"$history")" 4

# The guide's git commands go back to older code. The stand-in only changed the data, so this keeps
# the code as it is.
echo '--- Undo an upgrade: stop the app (step 2), then build and start it (step 3)'
docker compose stop app
docker compose up -d --build
wait_until_healthy
logs=$(docker compose logs app)
grep -q "Couldn't migrate the setup of user" <<<"$logs" ||
	fail "The app didn't find the setup it can't read"

echo '--- Step 4: restore the newest earlier setup from before the upgrade, on the Setup page'
sign_in
page=$(request "$address/setups")
grep -q 'name="revision" value="2"' <<<"$page" || fail "The Setup page doesn't offer revision 2"
reply=$(submit --data 'revision=2' "$address/setups?/restore")
grep -q '"type":"success".*Restored\.' <<<"$reply" || fail "Restore didn't work: $reply"

restored=$(rows_of setup_revisions)
expect 'Revisions that were already there' "$(head -n 3 <<<"$restored")" "$revisions"
expect 'Setup revisions' "$(grep -c . <<<"$restored")" 4
expect 'The current setup is the one from before the upgrade' "$(in_database '
	const setupOf = db.prepare("select setup from setup_revisions where revision = ?").pluck();
	console.log(setupOf.get(4) === setupOf.get(2));')" true
current=$(request "$address/api/v1/setups/current")
grep -q '"revision":4,.*"schema":"'"$format"'"' <<<"$current" ||
	fail "The app doesn't use the restored setup: $current"

echo '--- The account still signs in, and every workout is there'
sign_in
expect 'Workouts after the undo' "$(rows_of $history_tables)" "$history"

echo '--- Restoring and undoing an upgrade work'
