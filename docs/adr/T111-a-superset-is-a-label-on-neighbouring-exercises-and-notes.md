---
date: 2027-01-01
topics: ["setup"]
paths: ["src/lib/setup/schema.ts", "src/lib/setup/references.ts", "src/lib/setup/supersets.ts", "src/lib/setup/edit/**", "src/routes/workouts/edit/draft.ts", "src/lib/server/setups/describe-changes.ts"]
amended_by: [T127, T172]
---

# A superset is a label on neighbouring exercises, and notes and rest times are optional fields that are exported with the setup

## Context

The coming one-page workout screen needs form notes, rest times for each exercise, supersets and a way for a setup to ask for that screen. Setups are written by agents and edited by hand, and they're exported to share (see 0021). A new optional field needs no new format (see 0015).

## Decision

**Fields.** All are optional, and the format stays `ironaut/1`.

- `note` on an exercise in a day is plain text with no placeholders
- `restSeconds` on an exercise in a day is one number for every set, or a list with exactly one number for each of `sets`. 0 means no rest. Left out, the screen's rest timer applies
- `superset` on an exercise in a day is a label. Exercises next to each other in a day with the same label are one superset, done one set of each in turn. A label has to be on two or more exercises, all next to each other. Each day's labels are separate
- `screens.workoutStyle` is `"one-page"` or `"one-set"`. Left out, it means `"one-set"`. `screens.workout` and its required components stay required with either

**Editing.** Every function in `src/lib/setup/edit/` that removes or reorders exercises leaves valid supersets.

- For each label in the day, the longest run of two or more neighbours keeps it, or the first if tied. Every other exercise with that label loses its `superset`, and nothing else about it changes
- Moving or adding an exercise into the middle of a superset doesn't add it to the superset
- An edit that moves several exercises uses `arrangeExercises`, which tidies supersets once, in the final order
- When `sets` changes, a list of rests is cut from the end or has its last rest repeated

**Exporting.** Notes are exported with the rest of the setup, and the file stays `ironaut-export/1`. The docs say that notes can be personal and should be read before sharing.

## Alternatives rejected

- **A superset as a list of exercise indexes**: moving or removing an exercise would leave the indexes pointing at the wrong ones
- **A superset as a group that holds its exercises**: a day's `exercises` would no longer be a plain list of exercises, so it would need a new format and a migration, and everything that reads a day would have to change
- **Accepting a label on one exercise, or on exercises that are apart**: it's probably a mistake, and an agent would get no error for it
- **Refusing an edit that splits a superset**: supersets can't be changed by hand yet, so the person would have no way to fix it
- **Tidying after each move of a longer edit**: going from `[x, a, a]` to `[a, a, x]` passes through `[a, x, a]`, which would lose a superset that's whole at the end
- **Leaving notes out of the export**: a shared setup would lose its form cues, and a person moving to another server would lose their notes

## Consequences

- An exercise's superset can only be worked out from its whole day. `src/lib/setup/supersets.ts` does this
- Renaming a label changes the setup but not what it means, so `describeChanges` says nothing about it
- Someone who shares a setup without reading it can share a personal note
- An older Ironaut refuses a setup that uses any of these fields (see 0003)
