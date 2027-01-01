---
date: 2026-12-31
topics: ["setup", "database", "sign-in"]
paths: ["src/lib/server/setups/**", "src/routes/api/v1/setups/**"]
amended_by: [15, 29, T106, T131]
---

# Setup revisions never change, and only a signed-in person can put a proposal into effect

## Context

A person's setup decides what they train, and agents will be able to suggest changes to it. A person has to see and agree to each change before it takes effect, and be able to go back. An agent acts for someone who has signed in, so code that only receives a user ID can't tell the two apart.

## Decision

**Revisions**

- Each person's setups are numbered from 1, and the highest number is the current one. A revision is never changed or deleted, except along with its person
- Restoring an earlier revision adds a new one with the same content
- The default setup is stored as revision 1 the first time a person's setup is used

**Proposals**

- A proposal is a whole setup, made against a specific revision. It's refused if that isn't the current revision, both when it's made and when it's approved
- An invalid setup is never saved. If a proposal is both out of date and invalid, the reply says it's out of date
- Several proposals can wait at once. Approving one puts the others out of date, so they can only be rejected

**Who can decide**

- Approving, rejecting and restoring are in `src/lib/server/setups/decide.ts`. Each takes the request's cookies and checks the session itself. None accepts a user ID
- They're never available to an agent's connection. Nothing under `/api/v1/` or `/mcp` imports that file, directly or through another file, and a test fails if something does
- `describeChanges` writes the summary that people approve from, so every difference between two setups has to produce a sentence

## Alternatives rejected

- **Proposals as patches**: the validator checks whole setups, and a patch means something different once the setup under it has changed
- **Merging a proposal into a setup that has moved on**: the person would approve one setup and get another
- **Making an earlier revision current again when it's restored**: the numbers would no longer say what was in effect when
- **Passing a user ID to approve, reject and restore**: an agent's connection has one, so a mistake in one route would let an agent approve its own proposal
- **Storing the default setup when an account is created**: accounts from before this version would have none

## Consequences

- Approving, rejecting and restoring need a page with form actions. An API client can't do them, even with a session
- A change to the default setup doesn't reach people who already have a revision
- Every revision holds a whole setup, and they're all kept, so the tables only grow
- A field added to the setup format has to be described in `describe-changes.ts` before the code compiles
