---
date: 2027-01-01
topics: ["offline", "history"]
paths: ["src/lib/server/offline/**"]
amends: [35]
---

# The download also keeps the last session of each day

## Context

The Workouts page says when each workout was last done, also offline. The history that 0035 has the server pick can miss a workout last done before the latest 30 sessions, which would then show as not done yet.

## Decision

This adds to 0035's list of the history the download keeps. The rest of 0035 stands.

- The last session with sets of each day in the history is kept, however long ago it was

## Alternatives rejected

- **Keeping more of the latest sessions**: any fixed number can miss a workout that's done rarely
- **Sending the dates on their own**: they could disagree with the history on the device, which also has the sets that haven't been sent

## Consequences

- The download grows by at most one session for each day key that has ever been used
- If every set of that last session is removed on the device, an older one that wasn't downloaded isn't found until the next download
