# Rule engine test cases

These JSON files define what the rule engine does. The TypeScript engine runs every case in `../rules.test.ts`, and an engine in another language must pass them too. To change the engine's behaviour, change or add a case.

Each file is a list of cases:

| Field      | Meaning                                |
| ---------- | -------------------------------------- |
| `name`     | What the case shows                    |
| `input`    | Everything the engine is given         |
| `expected` | The exact result, with no extra fields |

## `input`

| Field                | Meaning                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `exercise`           | `exercise`, `sets` and `repRange` from the exercise's entry in an `ironaut/1` setup                           |
| `rules`              | The progression rule list, in the `ironaut/1` format                                                          |
| `equipment`          | The ID of the equipment to set a target for                                                                   |
| `position`           | The exercise's place in the workout, from 1                                                                   |
| `history`            | Past sessions, oldest first. Each has `sets`, which can include other exercises, other equipment and warm-ups |
| `availableWeightsKg` | The weights available on the equipment, in any order. Can be empty                                            |

Each set in `history` has:

| Field                          | Meaning                                                                     |
| ------------------------------ | --------------------------------------------------------------------------- |
| `exercise`, `equipment`        | The IDs of what was used                                                    |
| `position`                     | The exercise's place in that workout, from 1. Sets of one exercise share it |
| `isWarmup`                     | `true` for a warm-up set, `false` for a working set                         |
| `weightKg`                     | The weight in kg, unrounded                                                 |
| `fullReps`                     | Full reps                                                                   |
| `partialReps`, `restPauseReps` | Optional. Rules never count them                                            |

## `expected`

`kind` is one of:

- `startingWeightNeeded`: there are no working sets for this exercise and equipment. There are no other fields
- `target`: has `weightKg`, `aimReps` and, when the matching rule raises one, `flag`

## Comparing weights

Weights within 0.000001 kg of each other are the same weight. Weights set in lb are stored as unrounded kg, so taking a percentage off can land a tiny fraction away from an available weight.

`weightKg` in a target is always copied from the history or from `availableWeightsKg`, never calculated, so it can be compared exactly.
