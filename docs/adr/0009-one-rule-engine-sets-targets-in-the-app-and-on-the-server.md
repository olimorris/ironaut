---
date: 2026-12-31
topics: ["setup", "rules"]
paths: ["src/lib/rules/**"]
---

# One rule engine sets targets in the app and on the server, and shared JSON cases define its behaviour

## Context

The app works out targets on the device, offline, and the server replays rules for previews. The [v1 spec](../spec/ironaut-v1.md) says both must always give the same answer, and that a later Swift app must be able to prove it matches. The v1 spec also leaves parts of the progression rules open.

## Decision

- `src/lib/rules/` is the only code that works out a target. The browser and the server both import it, so it uses no database, network, UI or `src/lib/server/` code and doesn't read the clock. The caller passes in everything it needs
- The JSON cases in `src/lib/rules/cases/` define the engine's behaviour. They hold nothing specific to TypeScript, and an engine in another language must pass all of them. A change in behaviour needs a changed or added case
- Rules use the types from `src/lib/setup/`. The engine doesn't define its own
- The module exports the two weight lookups, the next weight up and the heaviest at or below a weight. Other code uses these instead of writing its own

These readings fill the gaps in the v1 spec:

- **Session weight** is the heaviest working set. Only working sets at that weight count towards rules. Programmed sets that are missing or lighter count as falling short, so an unfinished session can't trigger an increase
- **`last` reps** is the lowest full reps among those sets. `last+1` isn't capped at the top of the range
- **A decline** is a lower weight than the comparable session before, or fewer full reps at the same weight. A lower weight counts even if a rule's reduce set it, so a rule with `declines` that reduces the weight can trigger again at the next session and keep reducing
- **Fewer full reps**, for a decline, compares the total across those sets
- **The starting point** is the latest session with the same exercise and equipment, in any place in the workout. Place only matters for declines
- **An exercise done twice in one workout** uses the sets from the place the target is for. If that session has none there, it uses the last place the exercise was done
- **Counts** match at the rule's number or more. Sessions at this weight are counted back from the latest one until the weight changes, in any place in the workout
- **No rep aim in a rule** means the bottom of the rep range
- **Hold** keeps the last session's weight, even if it isn't an available weight. Increasing from such a weight goes to the next available weight above it
- **At the ends of the list**, increase keeps the current weight when nothing heavier is available, and reduce uses the lightest weight when nothing is light enough. The rule's rep aim still applies. With no available weights at all, both keep the current weight
- **Weights within 0.000001 kg** are the same weight. Weights set in lb are stored as unrounded kg, and taking a percentage off can otherwise land just below an available weight and skip it

## Alternatives rejected

- **Working out targets only on the server**: workouts have to work offline
- **Separate engines for the app and the server**: they could give different answers, and a preview would then promise a target the app doesn't set
- **Defining behaviour in TypeScript tests**: a Swift engine couldn't run them
- **Keeping the weight lookups in `src/lib/server/equipment/`**: SvelteKit keeps that folder out of browser code, and the engine needs them there

## Consequences

- Callers turn stored history into the engine's input, with sessions oldest first
- The case format is shared with other engines, so renaming its fields breaks them
- The engine trusts its input. It throws if no rule matches, which can't happen with a rule list that passed `validateSetup`
