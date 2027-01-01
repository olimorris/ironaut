---
date: 2026-12-31
topics: ["database", "api", "history"]
paths: ["src/lib/history/**", "src/lib/server/history/**", "src/routes/api/v1/sessions/**", "src/routes/api/v1/sets/**"]
amended_by: [17, 32, 36, T103, T131]
---

# Devices make history's IDs, the first send is kept, and history has no links to the setup

## Context

A phone can send a set, lose the connection before the answer arrives, and not know whether it was saved. Sending it again mustn't add a second copy. The [v1 spec](../spec/ironaut-v1.md) also says that changing or deleting a setup must not affect history. Sets can arrive long after they were done, when the setup, exercise or equipment they used may have changed or gone.

## Decision

**IDs and repeats**

- The device makes the ID of each session and set, as a lowercase UUID, and sends the same ID when it tries again
- The first send of an ID is kept. A repeat succeeds and changes nothing, even if its contents differ, and the answer holds what's stored. A new item gets a 201 and a repeat gets a 200
- An ID is unique per person, not across the server. Two people can use the same one, and each has their own row
- A set is only stored if its session is. Otherwise `/api/v1/sets` answers 409, which that route uses for nothing else, so a device knows to send the session and try again

**Kept apart from the setup**

- History has no foreign keys to setups, revisions, exercises or equipment. It holds their IDs as plain values, and the API doesn't check that they exist
- Its only links are from a set to its session, and from both to their person. Deleting the account deletes them
- A session holds the calendar date where the person was, sent by the device. Date ranges use that date

**One owner**

- `src/lib/server/history/` is the only code that reads or writes the history tables. It takes the person's ID from its caller and knows nothing about requests, so other callers, such as MCP tools, can use it
- `src/lib/history/` has the types, the input checks and the conversion to the rule engine's input. It works in the browser

## Alternatives rejected

- **The server making the IDs**: it can't tell a retry from a second identical set
- **Refusing a repeat with an error**: the device would have to treat one error as success
- **Keeping the latest send**: a late retry would undo a change made since the first one
- **IDs unique across the server**: sending an ID that someone else had used would have to fail, which would block the set and reveal that the ID exists
- **Storing a set without its session**: it would have no date, and would be missing from date ranges until the session arrived
- **Foreign keys to exercises and equipment**: built-in exercises aren't in the database, and a set for something deleted while the device was offline would be refused and lost

## Consequences

- Changing a stored set needs its own route. Sending it again with new values does nothing
- Any query on these tables has to match on the person as well as the ID
- History can hold an ID that nothing else has, so code that shows names has to cope with a missing one
- The tables are `workout_sessions` and `workout_sets`, because `sessions` already holds who's signed in
