---
date: 2026-12-31
topics: ["setup", "exercises"]
paths: ["src/lib/server/setups/**", "src/lib/server/exercises/**", "src/routes/api/v1/setups/**"]
amends: [14]
---

# An imported setup is an ordinary proposal, and its custom exercises are added only when it's approved

## Context

A person can import the file that another Ironaut server exported (see 0021). The setup may use custom exercises that don't exist here, and custom exercise IDs are unique across every account on a server (see 0012). The file comes from a stranger.

## Decision

This adds to 0014 and replaces none of its rules.

**An ordinary proposal**

- Importing makes one proposal against the current revision. It's approved, rejected and undone like any other, so importing never changes the setup by itself
- An older setup format is migrated before it's validated (see 0015). Unknown setup and export formats are refused

**Exercises**

- Importing creates no exercises. The proposal stores the file's exercises that its setup uses, and approving adds them in the same transaction as the new revision. Rejecting adds none
- Added exercises stay when the import is undone

**ID clashes**

- If the person has an exercise with the same ID, name, equipment type and muscles, it's reused. The order of the muscles doesn't count
- If the ID belongs to anything else, including another account's identical exercise, the imported one gets a new ID and every reference in the proposed setup uses it. Existing exercises are never changed
- This is settled when importing and again when approving, so the proposal's setup can change at approval

**The file is untrusted**

- It's refused if it's over 1 MB, before it's parsed, or has unknown fields, or fails validation or migration. A refused file stores nothing and never causes a server error
- Its exercises are held to the same rules as ones added by hand, and its text is only ever shown as plain text

## Alternatives rejected

- **Creating the exercises when importing**: a rejected or forgotten import would leave a stranger's exercises in the person's library, and they can only be hidden, not deleted
- **Keeping the file's ID and overwriting what has it**: a stranger's file could rename or change exercises that history uses
- **Always giving imported exercises new IDs**: importing a setup you exported yourself would copy every custom exercise
- **Removing added exercises on undo**: workout history may already use them
- **Ignoring unknown fields**: the same reason as in 0003 and 0021

## Consequences

- A waiting import's setup refers to exercises that don't exist yet, so anything that names its exercises has to include the proposal's
- Importing the same file again after its IDs were replaced adds another copy of those exercises
- Anything that approves a proposal has to add its exercises too, which `decide.ts` does
