---
date: 2026-12-31
topics: ["exercises"]
paths: ["src/lib/exercises/**", "src/lib/server/exercises/**"]
amends: [4]
---

# Custom exercise IDs start with custom-, which no built-in ID does

## Context

People can add their own exercises, which setups and history refer to by ID, as they do built-in ones. 0004 keeps built-in IDs fixed and leaves open how custom IDs avoid them, including built-ins added by a later version.

## Decision

This adds to 0004 and replaces none of its rules.

- A custom exercise's ID is `custom-` followed by 16 random hex digits. The server makes it, and it never changes, even when the exercise is renamed
- No built-in ID starts with `custom-`. A test fails if one does
- Custom exercises are hidden, not deleted, so that setups and history keep working. Deleting the account deletes them
- `listUserExercises` in `src/lib/server/exercises/` returns everything a person can use, hidden exercises included. A setup's known IDs come from it

## Alternatives rejected

- **An ID made from the name, such as `zercher-carry`**: a later built-in could take it, and after a rename it would name the wrong thing
- **A plain UUID**: nothing would stop a built-in ID having the same shape, and a reader couldn't tell that an ID is a custom one
- **A prefix with a colon, such as `custom:`**: the `ironaut/1` format only allows lowercase words and numbers joined by hyphens (see 0003)
- **Deleting custom exercises**: setups and history would point at nothing

## Consequences

- A custom exercise's ID doesn't say which movement it is, so people and agents have to look up its name
