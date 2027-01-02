---
date: 2027-01-02
topics: ["setup"]
paths: ["src/lib/workout/today.ts", "src/lib/workout/Workouts.svelte", "src/lib/setup/schema.ts", "src/lib/server/setups/describe-changes.ts"]
amends: [T111]
---

# A setup that leaves out workoutStyle opens workouts on the one-page screen

## Context

A person should be able to edit any workout and add exercises as they go, and only the one-page screen does that (see T112). T111 made a setup that leaves out `screens.workoutStyle` mean `"one-set"`, so a new account, and each built-in setup, opened the screen that can't.

## Decision

- A setup that leaves out `screens.workoutStyle` means `"one-page"`. `"one-set"` has to be asked for
- This replaces only T111's rule about leaving out `workoutStyle`. The field stays optional, and the format stays `ironaut/1`
- It changes how the field is read, so it covers setups already stored. No stored setup is rewritten, and the built-in setups still leave it out
- A workout in progress keeps the screen it started with, as in T114

## Alternatives rejected

- **Writing `"one-page"` into the built-in setups only**: setups already stored, and those from agents or files that leave it out, would stay on one set at a time
- **A migration that adds `"one-page"` to stored setups**: setup revisions never change (see 0014), and adding a revision for everyone would put their waiting proposals out of date, for the same result
- **Removing the one-set screen, or adding editing to it**: people who want large controls for one set keep it, and changing either screen is a separate question

## Consequences

- People whose setup left it out see the one-page screen from their next workout, and can switch back on the Workouts page
- A setup's `screens.workout` layout, including those of the built-in 5x5 and Heavy Duty setups, shows only with `"one-set"`, although it's still required
- Code that reads `workoutStyle` has to treat a missing value as `"one-page"`
