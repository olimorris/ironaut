---
date: 2026-12-31
topics: ["setup"]
paths: ["src/lib/setup/migrat*.ts", "src/lib/setup/schema.ts", "src/lib/server/setups/**"]
amends: [14]
---

# A setup format change ships with a migration, which the app runs when it starts

## Context

Every stored setup names its format in `schema` (see 0003). When a new version of Ironaut changes the format, people have to keep their setups without doing anything. Revisions never change (see 0014), so old formats stay in the database for good. There has only been one format so far, `ironaut/1`.

## Decision

**Adding a format change**

A change needs a new format if a setup that was valid could become invalid or mean something different. A new optional field doesn't. To make one:

1. In `src/lib/setup/schema.ts`, change the format and raise the number in `schema`, such as `ironaut/1` to `ironaut/2`
2. In `src/lib/setup/migrations.ts`, add an entry to the end of `formatMigrations`. Its `from` is the format being replaced. A test fails if it's missing
3. Update the built-in setups, the test fixtures and `describe-changes.ts` to the new format
4. Test the migration with whole setups in the old format, written out in the test

A migration works from the setup alone, and doesn't use the types or built-in setups, which move on with the format. Once released, a migration isn't removed or changed to give a different result.

**Running it**

- When the app starts, each person's current setup in an older format is migrated, validated and saved as a new revision. This replaces 0014's rule that only a signed-in person changes which setup is in effect, for this case only
- If a setup can't be migrated or isn't valid afterwards, it's left as it was, the error is logged with the person's user ID, and the app still starts. It's tried again at each start
- Restoring a revision in an older format migrates and validates it first, so the new revision can differ from the one restored. This replaces 0014's rule that the content is the same
- A waiting proposal is out of date if its format isn't the current one, as well as when its base revision isn't. `isOutOfDate` is worked out when a proposal is read, and isn't stored

## Alternatives rejected

- **Migrating setups in a database migration**: those are SQL, which can't run the validator, and one bad setup would stop the app from starting
- **Migrating each time a setup is read**: every reader would have to remember to do it, and the revision number would stay the same while the setup changed
- **Rewriting stored revisions**: a mistake in a migration would destroy the original
- **Migrating waiting proposals**: the person would approve a setup that neither they nor their agent wrote
- **Storing "out of date" as a proposal status**: it follows from the base revision and the format, so a stored copy could disagree with them

## Consequences

- `readRevision` can return an earlier revision in an older format. Code that reads one, other than to show it as stored, has to call `toCurrentFormat` first
- Someone whose setup can't be migrated keeps one that the app may not be able to use. They can approve a new proposal, or restore an earlier revision that does migrate
- Going back to an older version of Ironaut leaves people with setups it doesn't know. It logs them and leaves them alone
- The app only backs up before a database migration (see 0008), so a format change alone doesn't trigger a backup. The earlier revisions are the way back
