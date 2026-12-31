---
date: 2026-12-31
topics: ["connected-apps", "history"]
paths: ["src/lib/server/mcp/log-workout.ts", "src/lib/server/mcp/repeats.ts"]
amends: [16]
---

# log_workout makes its history IDs from the requestId, and how it does so never changes

## Context

0016 has the device make the ID of each session and set, so that sending one again adds nothing. An agent that calls `log_workout` can also lose the reply and try again. It sends one `requestId` for the whole workout, not an ID for the session and each set, so the server needs a way to recognise the repeat.

## Decision

This adds to 0016 for workouts logged by agents. Its rules for devices still apply.

- `log_workout` makes the IDs from the `requestId`, so the same `requestId` always gives the same IDs. Nothing else in the call affects them
- Each ID is made from the SHA-256 hash of a text, cut down and written as a version 8 UUID:
  - The session: `log_workout <requestId>`
  - Each set: `log_workout <requestId> set <index>`, where the index counts from 0 through the whole workout
- These texts, the hash and the way it becomes a UUID never change
- A call whose session ID is already in the person's history adds nothing, even if its contents differ. The reply has `isRepeat: true` and what the first call saved, which is read back through the set IDs
- The `requestId` has to be a lowercase UUID. The same one in capitals would give different IDs

## Alternatives rejected

- **Random IDs made by the server**: a repeat would look like a second workout, as 0016 says
- **A table of the `requestId`s already used**: the IDs in history already show whether a call was saved, so it would be one more table to keep in step
- **An ID from the agent for the session and every set**: it would have to make dozens of UUIDs and send the same ones again

## Consequences

- Changing how the IDs are made is expensive, because the old ones are already in people's history. A repeat of an earlier call would no longer find its session, and would add the workout again
- Changing only the set IDs breaks repeats too: the session would be found, but not its sets
- If the method ever has to change, `log_workout` must still look for IDs made the old way
- An agent that uses one `requestId` for two workouts gets the first one back, and the second isn't saved. `isRepeat` is how it can tell
