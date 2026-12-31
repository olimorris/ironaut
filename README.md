# Ironaut

Ironaut is a self-hosted strength training app that your own AI agent can reshape. It's early: so far you can only create the admin account, invite people, sign in and change your settings. The [v1 spec](docs/spec/ironaut-v1.md) says where it's going.

## Development

You need [Node](https://nodejs.org) 24.7 or later and [Bun](https://bun.sh) (the version in `packageManager` in `package.json`).

```sh
bun install
cp .env.example .env
bun run dev
```

Then open the address it prints, usually <http://localhost:5173>. The first time, it also prints a setup code, which you enter to create the admin account.

`DATABASE_PATH` in `.env` is the path of the SQLite database file. The app creates the file if it's missing, but not the folder it's in. Without the setting, `bun run dev` answers every page with an error and `bun run start` exits. `bun run start` doesn't read `.env`, so set it there yourself:

```sh
bun run build
DATABASE_PATH=ironaut.db ORIGIN=http://localhost:3000 bun run start
```

`ORIGIN` is the address people open the app at. Without it, the app expects HTTPS and refuses forms sent from an `http://` page. Anywhere but `localhost`, signing in needs HTTPS.

### Resetting a forgotten password

With Docker Compose, in the folder with `compose.yaml`, while the app is running:

```sh
docker compose exec app node scripts/reset-password.ts <email or username>
```

Running from source:

```sh
DATABASE_PATH=ironaut.db node scripts/reset-password.ts <email or username>
```

It asks for the new password, then signs the person out on every device. Without a terminal, it reads the password from one line of input.

### Turning off two-factor sign-in for someone

For someone who has lost both their phone and their recovery codes:

```sh
DATABASE_PATH=ironaut.db node scripts/turn-off-2fa.ts <email or username>
```

It deletes their key and recovery codes. Their password still works, and their devices stay signed in.

### Changing the database

Edit `src/lib/server/db/schema.ts`, then run `bun run db:generate --name=<what_it_does>` and commit what it adds to `drizzle/`. The app applies it the next time it starts. Never edit a migration that's on main.

Each new table or column also needs example rows in `src/lib/server/db/upgrade/rows/`. [ADR 0002](docs/adr/0002-data-lives-in-one-sqlite-database-accessed-through-drizzle.md) explains those, and what to do when `check:migrations` fails.

Before opening a pull request, run what CI runs:

```sh
bun run check
bun run lint
git fetch origin main
bun run check:migrations
python3 docs/adr/adr.py check
bun run test
bun run build
```

## Licence

[MIT](LICENSE)
