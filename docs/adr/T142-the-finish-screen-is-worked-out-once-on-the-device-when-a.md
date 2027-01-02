---
date: 2027-01-02
topics: ["history", "offline"]
paths: ["src/lib/workout/finish-summary.ts", "src/routes/workout/**"]
---

# The Finish screen is worked out once on the device when a workout ends, and isn't stored

## Context

A finished workout used to jump to Today. The person now sees how long it took, how each exercise compared with last time and what to aim for next (T142). No end time is stored, there may be no connection, and the device drops its copy of a workout once the server has it (see 0035), such as when Today opens in another tab.

## Decision

- The Finish screen replaces the workout at `/workout`. It only reports: sets are saved, sent and the workout ended before it shows. A workout with no working set done has no Finish screen, and goes to Today
- Its contents are worked out on the device once, by `finish-summary.ts`, at the moment the workout finishes, and kept in memory. Nothing stores them, so after a reload `/workout` says that no workout is in progress
- **Time** runs from the session's `startedAt` to the latest `completedAt` of its sets, in whole minutes
- **Results** are compared by each exercise's best working set on each piece of equipment: the heaviest, then the one with the most full reps. It's compared with the best set, chosen the same way, from the last workout that started earlier and had that exercise on that equipment. Weights are compared as shown, in the person's unit, so two that look the same are the same
- **Next targets** come from `targetFor`, with the setup that the workout started with and its own sets added to the history. An exercise's place, rep range and rules are its own in that setup, from the day trained or else another day, even if it was swapped in elsewhere or its own place was skipped. One that isn't in the setup uses those it had in the workout
- An offer to save the workout to the setup (see T128) is a button on this screen. It isn't opened by itself

## Alternatives rejected

- **Timing to when Finish is pressed**: forgetting to press it would add hours, and History couldn't work the time out later
- **Comparing total reps, as a rule's decline does**: the screen shows one set, so that's what's compared
- **Storing the summary, or a page of its own**: more data to keep, clear and tell apart by account, for a screen that's read once
- **Working it out as the screen draws**: the device's copy can be removed while it's open, and the screen would change or empty

## Consequences

- "Below last time" can show for an exercise that the rules don't count as a decline, and the other way round
- The next target ignores setup changes made during the workout, including ones then accepted from its offer
- An exercise done at two places in a workout has one row, with one target
- History can work the time out the same way later
- `/workout` must not be reopened by new page data, or the screen would be lost
