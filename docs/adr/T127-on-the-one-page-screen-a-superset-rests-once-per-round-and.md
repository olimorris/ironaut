---
date: 2027-01-01
topics: ["history", "setup", "offline"]
paths: ["src/lib/workout/rests.ts", "src/lib/workout/open-workout.svelte.ts", "src/lib/workout/storage.ts", "src/lib/workout/one-page.svelte.ts", "src/lib/setup/schema.ts"]
amends: [T111, T114]
amended_by: [T128, T164]
---

# On the one-page screen a superset rests once per round, and the rest is kept with the workout

## Context

The one-page screen (see T114) gets a rest timer and shows supersets. Sets there can be ticked in any order, sets and exercises can be added, removed and swapped, and the app can be reloaded, put in the background or used with no connection during a rest. T111 gave `restSeconds` in a superset the same meaning as outside one: a rest after each set, before the next exercise's.

## Decision

**Which rest a set has**

- A warm-up has none. A working or to-failure set has its exercise's `restSeconds`, or else the length of the first `rest` timer in `screens.workout`, or else none. 0 means none
- A list goes by the set's number among the working sets at that place in the workout, and sets past its end use the last entry
- A swapped-in exercise keeps the replaced one's rests
- The timer's `autoStart` is only for the one-set screen. Ticking a set always starts its rest

**Supersets rest once per round**

- Round 1 is the first working set of each exercise, and so on. An exercise with no set left is skipped
- Only the set of the last exercise in a round has a rest, with that exercise's length
- This replaces T111's rule that `restSeconds` means the same in a superset. Its other rules stand
- A superset is neighbouring places in the workout with the same label. An added exercise never has one

**What this changes in T114**

- The one-page screen now uses one thing from `screens.workout`: the length of the first `rest` timer. So changing or removing that timer changes the rests on this screen. The rest of the layout still has no effect on it, and T114's other rules stand

**How the rest is kept**

- The workout in progress has an optional `rest`: when it started by the clock, its length, and the set whose tick started it
- The time left is always worked out from those. Changing the length changes only this rest, and skipping or dismissing removes it
- A rest whose set is no longer done doesn't count, however the set came to be undone or removed

## Alternatives rejected

- **A rest after every set of a superset, as T111 had it**: a superset is done with one rest after the round, not between its exercises
- **Keeping the seconds left and counting them down**: ticks stop while a phone is locked or the app is in the background
- **Keeping the rest only in the page**: a reload would lose it
- **Storing each set's rest in the workout when it starts**: it would be wrong after a set or exercise is added or removed, so it's worked out each time
- **Clearing the rest in each action that can undo or remove its set**: a set can also be removed elsewhere, such as in History

## Consequences

- A setup's `restSeconds` on an exercise that isn't last in its superset only matters for rounds where the ones after it have no set left
- A workout in progress without `rest` opens as before
