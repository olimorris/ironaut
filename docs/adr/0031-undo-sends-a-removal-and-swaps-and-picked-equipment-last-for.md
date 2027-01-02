---
date: 2026-12-31
topics: ["setup", "history"]
paths: ["src/lib/workout/*.ts", "src/lib/workout/*.svelte", "src/routes/workout/**"]
amends: [28]
amended_by: [36, T112, T114, T128, T163, T164]
---

# Undo sends a removal, and swaps and picked equipment last for one workout

## Context

A workout doesn't always go to plan: a set is logged by mistake, a machine is taken, or time runs out. The [v1 spec](../spec/ironaut-v1.md) and 0028 leave a workout using a fixed copy of its setup, and sending only on Done. An undone set may already be on the server, even if the device never got the reply, and a reload can't lose any of this.

## Decision

**Controls**

- Undo, swap, equipment and finish are in `WorkoutControls.svelte`, which the page draws outside the setup's components. A setup can't hide, move or style them

**Undo**

- Undo marks the last set's entry on the device as removed, with an edit ID and time that stay the same however often it's sent. It never deletes the entry
- The removal is always sent, as an edit (see 0017), even if the set was never confirmed. The first send of a set that's already undone is skipped
- The entry is removed along with its session, once the server has confirmed everything in it
- Code that merges the device's sets with the server's leaves out undone ones, even when the server's history still has them
- Undo also puts back the exercise, equipment and values the set was logged with

**Swaps and equipment**

- Swaps and picked equipment are stored in the workout in progress, beside its copy of the setup, which never changes. A swap is stored by position and equipment by exercise
- `exercisesOf` in `progress.ts` applies the swaps. Read a workout's exercises only through it
- A swapped-in exercise takes over the position's sets, rep range and rules. Sets already done there still count, so it covers only those left
- The equipment used is what was picked in this workout, or else what was last used for the exercise, or else the first piece of its type

**Finishing early**

- It ends the workout on the device and keeps every logged set. It asks first

**What this changes in 0028**

- "For now only Done sends": undo and finishing early send too
- "The workout uses only that copy": it uses the copy with its swaps applied
- The current set comes from the sets that aren't undone, and its exercise from the swaps

The rest of 0028 still applies.

## Alternatives rejected

- **Deleting an unconfirmed set from the device**: it may have reached the server with the reply lost, or be on its way, and it would come back in history
- **Dropping the entry once its removal is confirmed**: a page that's already open can have history from before the removal, and would count the set again
- **Writing a swap into the workout's copy of the setup**: its sets record a setup revision, and the copy would no longer match it

## Consequences

- The last Done still ends the workout at once, so that set can't be undone from the workout screen
- Anything new that reads `readSessions()` has to handle `undoneSets` as well as `sets`
- A new field in the workout in progress needs a default in `readWorkout()`, because a workout stored by an earlier version lacks it
- A workout finished with nothing ever logged leaves its session on the device. It's never sent and doesn't count as a workout
