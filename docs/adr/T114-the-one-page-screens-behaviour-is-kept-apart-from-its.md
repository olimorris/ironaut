---
date: 2027-01-01
topics: ["layout", "setup", "history"]
paths: ["src/lib/workout/**", "src/routes/workout/**"]
amends: [31]
amended_by: [T127]
---

# The one-page screen's behaviour is kept apart from its drawing, and the screen is chosen only when a workout starts

## Context

A second workout screen shows every exercise and set on one page, on the model from T112. A revised design for it is coming, so its look will be replaced soon. The components in `screens.workout` (see 0011) each draw a part of one set, and can't be laid out as a page of rows. The two screens keep a workout in progress differently, so one can't take over from the other part way.

## Decision

**Behaviour and drawing**

- `OnePageWorkout` in `src/lib/workout/one-page.svelte.ts` holds the screen's state: every word and value shown, what each control does, which panel is open and where the focus has to move. It draws nothing
- The components in `src/lib/workout/one-page/` only draw what it gives them and tell it what was pressed or typed. A new design replaces only these
- What the workout itself does, such as where values start and what lines up with last time, stays in `OpenWorkout`

**The setup's components**

- The one-page screen doesn't use `screens.workout`. Of the messages in `voice`, it shows only a target's flag message

**Choosing the screen**

- `screens.workoutStyle` is read only when a workout starts. One for the one-page screen has its own list of exercises (see T112), and that list is what opens it from then on
- Switching on the Workouts page is the person's own edit of `workoutStyle` (see T106)

**Values**

- Every working set starts at the target, or the starting weight. Changing or ticking a set doesn't change what another starts at

**What this changes in 0031**

- The one-page screen has its own controls instead of `WorkoutControls.svelte`. Any done set can be undone, and Finish asks first only if a set isn't ticked

## Alternatives rejected

- **Drawing the page from `screens.workout`**: its components show one set, and a setup's sizes and order don't mean anything for a row
- **Reading `workoutStyle` each time a workout opens**: a switch or an approved change would move a workout in progress to a screen that can't read it
- **Keeping the screen's state in the Svelte files**: a redesign would have to rewrite the behaviour with the look
- **Carrying a ticked set's weight to the sets after it**: it changes rows the person didn't touch, and the target they're all meant to reach

## Consequences

- A setup's workout screen layout has no effect on the one-page screen
- Anything the screen should do goes in the module first, so a design can't drop it by accident
- Someone who lifts a different weight from the target changes each set, or fills it from last time
