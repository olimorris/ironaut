---
date: 2027-01-02
topics: ["history", "setup", "offline"]
paths: ["src/lib/workout/*.ts", "src/lib/workout/*.svelte", "src/lib/workout/one-page/Panels.svelte"]
amends: [31, T127]
---

# Complete sets ticks every set left, is refused without a weight, and starts no rest

## Context

Finishing with sets left kept only the ticked ones. People who did every set but didn't tick them all had to tick each one first, which also started a rest each time. A set saved with a weight nobody chose would go into history and into later targets.

## Decision

**What Complete sets saves**

- It's offered, with discarding and cancelling, when Finish is pressed with sets left. It saves every set left and finishes the workout
- On the one-page screen, that's every unticked set, warm-ups included, with the weight, reps, type and equipment its row shows
- On the one-set screen, the current set is saved with what's on screen, and each later set with its exercise's target weight and reps, with swaps, picked equipment and starting weights applied. Warm-ups are only a guide there, so none are saved
- They count like any other done set. A set that was undone earlier is still sent as an edit (see T112)

**When it's refused**

- It isn't available while any set left has no weight, and the panel names the exercises. A weight of 0 is a weight
- It's all or nothing: every set is checked before any is saved. If one can't be saved, such as with blank reps, none is, the workout stays open and the panel says why

**No rest**

- It starts no rest on either screen

**What this changes**

- In 0031, finishing early kept only the logged sets. That's now one of the choices, called Discard sets
- In T127, ticking a set always starts its rest. Ticking them all with Complete sets doesn't

## Alternatives rejected

- **Completing the sets that have a weight and dropping the others**: the person asked to complete them, and would lose some without noticing
- **Guessing a missing weight**: it would go into history and set later targets
- **Ticking each set as the box does**: each one would start a rest
- **Using the weight just done for the later sets on the one-set screen**: they aim for the target, and only the current set's values have been seen

## Consequences

- Sets saved together are a millisecond apart, so that their order is kept
- If the device runs out of room part way, the sets already saved stay done, the workout stays open and pressing again saves the rest
