# Setup format

A setup is one JSON document that says what a person trains, how their targets progress and what the workout screen shows. Its format is `ironaut/1`.

It never holds the weights to lift, equipment, workout history or anything secret. Ironaut works out each weight from the person's history, the rules and the weights their equipment has.

## A complete example

```json
{
	"schema": "ironaut/1",
	"name": "Full body",
	"programme": {
		"rotation": ["a", "b"],
		"minRestDays": 1,
		"days": {
			"a": {
				"name": "Day A",
				"exercises": [
					{
						"exercise": "barbell-squat",
						"sets": 3,
						"repRange": [5, 8],
						"warmup": "ramp",
						"progression": "double"
					},
					{
						"exercise": "barbell-bench-press",
						"sets": 3,
						"repRange": [6, 10],
						"progression": "double"
					}
				]
			},
			"b": {
				"name": "Day B",
				"exercises": [
					{
						"exercise": "deadlift",
						"sets": 1,
						"repRange": [5, 5],
						"toFailure": false,
						"warmup": "ramp",
						"progression": "double"
					}
				]
			}
		}
	},
	"warmups": {
		"ramp": [
			{ "percent": 50, "reps": 5 },
			{ "percent": 75, "reps": 3 }
		]
	},
	"progression": {
		"double": [
			{ "when": { "declines": 2 }, "then": { "weight": "hold", "flag": "decline" } },
			{
				"when": { "allSetsAtLeast": "range.max" },
				"then": { "weight": "increase", "aimReps": "range.min" }
			},
			{ "then": { "weight": "hold", "aimReps": "last+1" } }
		]
	},
	"voice": {
		"beforeSet": "{weight} for {aimReps}.",
		"decline": "Two sessions down on {exercise}. Check your recovery."
	},
	"screens": {
		"workout": [
			{ "component": "target", "size": "large" },
			{ "component": "cue" },
			{ "component": "weight-stepper" },
			{ "component": "rep-stepper" },
			{ "component": "done-button", "position": "bottom" }
		]
	}
}
```

## The top level

All of these are required, and no others are allowed.

| Field         | Type   | What it is                                                        |
| ------------- | ------ | ----------------------------------------------------------------- |
| `schema`      | text   | Always `"ironaut/1"`                                              |
| `name`        | text   | The setup's name. Not empty                                       |
| `programme`   | object | [The days, their order and their exercises](#programme)           |
| `warmups`     | object | [Named warm-ups](#warmups). Can be `{}`                           |
| `progression` | object | Named lists of [rules](progression.md)                            |
| `voice`       | object | [Named messages](#voice). Can be `{}`                             |
| `screens`     | object | `{ "workout": [...] }`, a list of [components](workout-screen.md) |

The keys of `programme.days`, `warmups`, `progression` and `voice` are names you choose. `__proto__` can't be used. Unknown fields are errors at every level.

## `programme`

| Field         | Required | What it is                                                                                                                 |
| ------------- | -------- | -------------------------------------------------------------------------------------------------------------------------- |
| `rotation`    | Yes      | Day keys in the order to train them, at least one. It repeats, isn't tied to weekdays, and a day can appear more than once |
| `minRestDays` | No       | The fewest full rest days between workouts, 0 or more. Today warns when there were fewer, but still lets the person start  |
| `days`        | Yes      | The training days, by key                                                                                                  |

Each day has a `name` (not empty) and `exercises`, a list of at least one, in the order to do them.

The app offers the day after the last one done. A person can start any other day, and the rotation follows on from it.

## An exercise in a day

| Field         | Required | What it is                                                                                         |
| ------------- | -------- | -------------------------------------------------------------------------------------------------- |
| `exercise`    | Yes      | An [exercise ID](#exercise-ids)                                                                    |
| `sets`        | Yes      | Working sets to do, 1 or more. Warm-up sets are extra                                              |
| `repRange`    | Yes      | `[min, max]` full reps, each 1 or more, with `min` no higher than `max`. `[5, 5]` is a fixed count |
| `progression` | Yes      | A key in `progression`                                                                             |
| `toFailure`   | No       | `true` records each set done in the app as taken to failure                                        |
| `warmup`      | No       | A key in `warmups`                                                                                 |

The same exercise can be listed twice in a day.

## `warmups`

Each warm-up is a list of steps:

| Field     | What it is                                  |
| --------- | ------------------------------------------- |
| `percent` | Of the target weight, above 0 and up to 100 |
| `reps`    | Reps to do, 1 or more                       |

Each step uses the heaviest weight on the equipment that isn't above that percentage of the target, or the lightest one if all are above. With no target weight, or no weights on the equipment, there are no warm-up sets. Warm-ups are shown by the [`warmup-list`](workout-screen.md#warmup-list) component, and aren't logged by **Done**.

## `voice`

Each entry is a message. Two kinds are used:

- `beforeSet` is shown before a set
- Any other key is a message that a rule can raise with [`flag`](progression.md#results). It's shown before the first set of the exercise, ahead of `beforeSet`

Messages show only if the screen has a [`cue`](workout-screen.md#cue) component.

These placeholders work in messages, and in a `target`'s `wording`. Any other text in braces is an error.

| Placeholder  | Becomes                                                                      |
| ------------ | ---------------------------------------------------------------------------- |
| `{weight}`   | The target weight in the person's unit, to 2 decimal places, such as `32 kg` |
| `{aimReps}`  | The reps to aim for                                                          |
| `{exercise}` | The exercise's name                                                          |

Messages are plain text. HTML in them is shown as typed.

## Exercise IDs

A setup refers to exercises by ID and holds nothing else about them. Built-in IDs, such as `barbell-squat`, are the same on every server and are never changed or removed. A person's own exercises have IDs that start with `custom-`.

Find an ID with the `search_exercises` tool, with [`GET /api/v1/exercises`](api.md#exercises), or in [the built-in list](../../src/lib/exercises/library.ts).

## Validation

Ironaut refuses to save an invalid setup. Each error has a `path` and a `message`, such as:

- `programme.days.push.exercises[0].repRange`: The min must not be higher than the max
- `programme.rotation[2]`: "legs" isn't defined in programme.days
- `screens.workout`: No way to enter reps. Add `rep-stepper`

Names and IDs are only checked once the structure is right, so fixing one round of errors can bring up more.

The structure is published as a JSON Schema in the `format` field of `get_schema`. A JSON Schema can't express these, so Ironaut checks them as well:

- Every key in `rotation` is in `days`
- Every `exercise` is an ID the person can use
- Every `warmup`, `progression` and `flag` names something that exists
- In each rule list, the last rule leaves out `when`, and every other rule has one
- `min` isn't higher than `max` in `repRange`
- Only the three placeholders are used
- The workout screen has [the required components](workout-screen.md#what-every-screen-needs)

## Export files

**Export setup** gives a file that wraps the setup with the custom exercises it uses. Its format is `ironaut-export/1`.

```json
{
	"format": "ironaut-export/1",
	"setup": {
		"schema": "ironaut/1",
		"name": "Zercher day",
		"programme": {
			"rotation": ["only"],
			"days": {
				"only": {
					"name": "Only day",
					"exercises": [
						{
							"exercise": "custom-0123456789abcdef",
							"sets": 3,
							"repRange": [8, 12],
							"progression": "reps"
						}
					]
				}
			}
		},
		"warmups": {},
		"progression": { "reps": [{ "then": { "weight": "hold", "aimReps": "last+1" } }] },
		"voice": {},
		"screens": {
			"workout": [
				{ "component": "weight-stepper" },
				{ "component": "rep-stepper" },
				{ "component": "done-button" }
			]
		}
	},
	"exercises": [
		{
			"id": "custom-0123456789abcdef",
			"name": "Zercher carry",
			"equipment": "barbell",
			"mainMuscles": ["abs"],
			"secondaryMuscles": ["traps"]
		}
	]
}
```

| Field       | What it is                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------- |
| `format`    | Always `"ironaut-export/1"`                                                                       |
| `setup`     | The setup                                                                                         |
| `exercises` | Each custom exercise the setup uses: `id`, `name`, `equipment`, `mainMuscles`, `secondaryMuscles` |

An `id` is `custom-` and 16 hex characters. `equipment` is `barbell`, `dumbbell`, `machine`, `cable` or `bodyweight`. The muscles are `chest`, `front-delts`, `side-delts`, `rear-delts`, `triceps`, `biceps`, `forearms`, `lats`, `upper-back`, `traps`, `lower-back`, `abs`, `obliques`, `glutes`, `quads`, `hamstrings`, `adductors`, `abductors` and `calves`. `mainMuscles` has at least one, and no muscle is listed twice. A name has up to 100 characters.

A file can be up to 1 MB, and unknown fields are refused. Importing makes a proposal: nothing changes until the person accepts it. If an ID is already taken by a different exercise on the new server, the imported one gets a new ID and the setup is changed to match.

## Format versions

A setup in an older format is migrated before it's used, and an unknown format is refused. `ironaut/1` is the only format so far.
