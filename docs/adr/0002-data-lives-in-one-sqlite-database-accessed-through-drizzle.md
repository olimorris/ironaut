---
date: 2026-12-31
topics: ["database"]
paths: ["src/lib/server/db/**", "src/hooks.server.ts", "drizzle/**", "drizzle.config.ts", "scripts/check-migrations/**"]
amended_by: [8]
---

# Data lives in one SQLite database, accessed through Drizzle

## Context

Ironaut stores the training data of the few people who share a self-hosted install. It runs as one Node server (see 0001). Whoever runs it should only have to say where the data goes, and upgrading must never lose any of it. This record adapts Macronaut's ADR 0002, whose code Ironaut copies.

## Decision

- All data the server keeps is in one SQLite file. `DATABASE_PATH` says where, and has no default
- The app reads and writes it through the stable `drizzle-orm` release, with `better-sqlite3` as the driver
- Migrations are generated from `src/lib/server/db/schema.ts` into `drizzle/`, and committed. The app applies them when it starts, before it serves any request. If one fails, the app exits
- A migration on main never changes, because installs with people's data have already run it. An upgrade needs nothing beyond installing and starting the new version: no SQL, no extra command, no new database
- CI enforces this with `bun run check:migrations`, described below. A PR whose migration would break, be skipped or lose data on an install fails
- Foreign keys are off while migrations run and checked afterwards. Drizzle rebuilds a table by dropping the old one, which would otherwise delete or unlink the rows pointing at it
- Tests get their database from `createTestDb()` in `src/lib/server/db/testing.ts`, which gives each test its own, with the real migrations applied

## Alternatives rejected

- **A database server, such as Postgres**: it's a second service to install, run and back up
- **Node's built-in `node:sqlite` as the driver**: the stable `drizzle-orm` 0.45.4 has no driver for it. Macronaut found one only in the 1.0 pre-releases
- **Bun's SQLite driver**: the app runs on Node
- **Running migrations as a separate command**: people would have to remember it on every upgrade

## Consequences

- `better-sqlite3` is a native module, so the platform the app runs on needs a build of it
- `drizzle/` is read from the folder the app is started in, so a Docker image has to include it next to `build/`
- Drizzle applies only the migrations that are newer than the last one a database has had. If main gains a migration after a branch generated its own, the branch's can be skipped without an error, so it has to be redone
- The app doesn't back up the database before an upgrade. `check:migrations` tests upgrades on made-up rows, so it can't rule out a failure on an install's own data

### Redoing a branch's migration

When main has gained a migration since the branch generated its own:

1. Merge or rebase onto main. Resolve any conflict in `schema.ts` so that it has both changes
2. Note any SQL you added to the branch's migration by hand, because the next step deletes it
3. Replace the branch's `drizzle/` with main's: `rm -rf drizzle && git checkout origin/main -- drizzle`
4. Run `bun run db:generate`, then put back any SQL from step 2
5. Check that `git diff origin/main -- drizzle` only adds the branch's migration
6. If the branch has rows or declared changes for the old migration in `src/lib/server/db/upgrade/`, change them to the migration's new name
7. Run `bun run check:migrations`
8. If your own development database has had the old, unmerged migration, delete it. The app creates a new one. This is only for a developer's copy, never for an install

### Checking that an install can upgrade

`bun run check:migrations` compares the branch with main, and runs in CI's `check` job. Run `git fetch origin main` first, because it compares with your copy of `origin/main`. It checks that:

- **History**: main's migrations are untouched
- **Order**: new migrations are newer than all of main's, so Drizzle runs them
- **Schema**: `schema.ts` has no change that a migration doesn't cover
- **Upgrade**: a database on main's migrations, with rows in every table, upgrades with those rows intact

The rows are SQL files in `src/lib/server/db/upgrade/rows/`. Each is named after a migration, and goes in straight after that migration has run. Later migrations then upgrade the rows, as they would on an install.

A PR that adds a table or column adds rows for it, in a new file named after its migration. Every column needs a value in at least one row, and an `UPDATE` of an existing row is enough for a new column. Make the rows up. Never copy them from an install.

### Changing existing data on purpose

Dropping a table or column, or changing what's in one, fails the check unless the PR declares it. Add it to `src/lib/server/db/upgrade/declared-changes.json`:

```json
[
	{
		"migration": "0010_trim_notes",
		"table": "notes",
		"columns": ["text"],
		"rows": "text LIKE ' %'",
		"why": "Notes no longer start with a space"
	}
]
```

- `columns` lists the columns that can change or be dropped. The rows themselves still have to be there
- `rows` is an SQL condition on the table as it was before the migration, or `all`. Without `columns`, those rows can change in any way or be removed. Dropping a table needs `"rows": "all"`
- With both, only those columns in those rows can change
- A rename counts as dropping the old name, so declare that too. The check can't tell whether the data reached the new name, so check that yourself

Everything else is still compared, and the declaration covers only the migration it names. It can stay in the file after the PR is merged.
