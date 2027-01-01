# Work on Ironaut

## Run it locally

You need [Node](https://nodejs.org) 24.7 or later and [Bun](https://bun.sh) (the version in `packageManager` in `package.json`).

```sh
bun install
cp .env.example .env
bun run dev
```

Then open the address it prints, usually <http://localhost:5173>. The setup code for the admin account is in the terminal, and is printed when you open the first page.

`DATABASE_PATH` in `.env` is the path of the SQLite database file. The app creates the file if it's missing, but not the folder it's in. Without the setting, `bun run dev` answers every page with an error and `bun run start` exits.

To run the built app instead:

```sh
bun run build
DATABASE_PATH=ironaut.db ORIGIN=http://localhost:3000 BODY_SIZE_LIMIT=2M bun run start
```

It serves on port 3000 unless you set `PORT`. `bun run start` doesn't read `.env`, so set these on the command line, and run it from the root of the repo, because it reads the migrations from `drizzle/`. Without `ORIGIN`, the app expects HTTPS and refuses forms sent from an `http://` page.

Without `BODY_SIZE_LIMIT=2M`, the server refuses setup files over 512 KB, although the app accepts them up to 1 MB.

## Change the database

Edit `src/lib/server/db/schema.ts`, then generate a migration:

```sh
bun run db:generate --name=<what_it_does>
```

Commit what it adds to `drizzle/`. The app applies it the next time it starts. Never edit a migration that's on main.

Each new table or column also needs example rows in `src/lib/server/db/upgrade/rows/`. [ADR 0002](adr/0002-data-lives-in-one-sqlite-database-accessed-through-drizzle.md) explains those, and what to do when `check:migrations` fails.

## Checks

CI runs these on every pull request:

```sh
bun run check                  # types
bun run lint                   # formatting and lint rules (`bun run format` fixes formatting)
git fetch origin main          # check:migrations compares with origin/main
bun run check:migrations
python3 docs/adr/adr.py check  # decision records
bun run test
bun run build
```

`bun run test` needs Google Chrome, because some of the tests drive it. They look in the usual places on macOS and Linux. If yours is somewhere else, set `CHROME_PATH` to the path of the Chrome program.

CI also tests the Docker install:

```sh
bash docker/smoke-test.sh
bash docker/restore-test.sh   # restoring a backup and undoing an upgrade, as the guide says to
```

Both need Docker with Compose and port 4766 free, so run one at a time. They ignore `.env` and use volumes of their own, which they delete when they end.

## Where code goes

- `src/routes/`: pages and API endpoints
- `src/lib/server/`: server code, with a folder for each area, such as `auth` or `history`
- `src/lib/ui/`: shared components
- `src/lib/workout/`: the workout screen and its components, and what it saves on the device
- `src/lib/offline/` and `src/service-worker/`: working without a connection
- `src/lib/setup/`: the setup format, its checks and the built-in setups
- `src/lib/rules/`: the rules that set the next target

Tests are named `*.test.ts`. The end-to-end tests, of whole journeys in a browser, are in `tests/e2e/`. The others sit next to the code they test.

## Pull request titles

Write them as `type: what changed`, such as `feat: add the history screen`.

## Decision records

Architecture decisions are recorded in [`docs/adr/`](adr/). Before changing code, find the records about the paths you'll change:

```sh
python3 docs/adr/adr.py find <paths>
```

If you make a decision that's expensive to reverse, or replace an earlier one, record it in the same pull request with `python3 docs/adr/adr.py new`. `new --help` shows how.

A new record is named after the task that adds it, so tasks built at the same time can't clash:

| Record         | Reference | File name         |
| -------------- | --------- | ----------------- |
| A task's first | `T48`     | `T48-<title>.md`  |
| Its second     | `T48b`    | `T48b-<title>.md` |
| Its third      | `T48c`    | `T48c-<title>.md` |

`new` reads the task from a branch such as `orbit/t48-name`. On any other branch, pass `--task T48`. If there's no task, pass `--number` to take the next free number. Numbered records keep their numbers.

If `check` finds two records with the same reference, run `python3 docs/adr/adr.py renumber <file>` on the newer one, then `sync`. A numbered record gets the next free number, and a task record gets its task's next free letter.
