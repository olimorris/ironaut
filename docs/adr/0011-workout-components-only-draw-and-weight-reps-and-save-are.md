---
date: 2026-12-31
topics: ["layout", "setup"]
paths: ["src/lib/workout/components/**"]
amended_by: [T141]
---

# Workout components only draw, and weight, reps and save are always available

## Context

A setup's `screens.workout` picks the components on the workout screen, their order and their look. The approval page has to show a proposed layout with the same components, without logging anything. A setup can also be broken, or written for a newer version of Ironaut, and the [v1 spec](../spec/ironaut-v1.md) says a broken setup can't stop a workout.

## Decision

- Everything in `src/lib/workout/components/` only draws. The caller passes in every value and is told about every change, including a press of done. Nothing there fetches, saves, reads device storage or imports from `src/lib/server/`
- Weights arrive in the person's unit, with the next weight down and up. The components don't convert units or look up equipment
- Being drawn never reports a change. `startingReps` reads the rep stepper's starting value from the setup, and the caller puts it in the values
- `WorkoutScreen.svelte` checks each entry against the setup schema. It skips one that's unknown, hidden or invalid, and one that throws while drawing, and draws the rest
- A person can always enter weight, enter reps and save. When skipping leaves one of those out, the renderer adds that control in its default form. A target counts as the way to enter weight when there's no weight stepper
- `registry.ts` is the one list of components that can be drawn. `named-styles.ts` maps the setup's sizes and colours to tokens, and only those tokens reach the page's CSS

## Alternatives rejected

- **Components that load and save their own data**: a preview would need a workout behind it, and could change one
- **Drawing a component with a bad option in its default form**: it would hide the mistake. Only controls needed to log a set come back
- **Refusing to draw a broken setup**: someone halfway through a workout couldn't log the set
- **Trusting the validator alone**: it can't catch a component that throws, and a setup saved by one version may be opened by another

## Consequences

- The caller works out targets, weight steps and units, and decides what done does when a value is missing
- When a component throws during server rendering, SvelteKit still sends the page, but with a 500 status. In the browser nothing else is affected
- A component that threw stays skipped until its entry in the setup changes or the screen is drawn afresh
