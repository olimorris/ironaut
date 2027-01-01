# Shared test cases

One rule engine sets targets in the app and in previews on the server. JSON files define what it does, so an engine in another language, such as one in a native app, can show that it gives the same answers.

## The files

The rule cases are in [`src/lib/rules/cases/`](../../src/lib/rules/cases/), and its [README](../../src/lib/rules/cases/README.md) defines every field. The cases are the definition: where an engine and a case disagree, the engine is wrong.

| File                      | Covers                                                 |
| ------------------------- | ------------------------------------------------------ |
| `available-weights.json`  | Finding the next weight up, and reducing to a real one |
| `declines.json`           | What counts as a decline, and which sessions compare   |
| `double-progression.json` | Adding reps, then weight                               |
| `five-by-five.json`       | Linear progression, and reducing after a stall         |
| `heavy-duty.json`         | One set to failure                                     |

Each file is a list of cases with a `name`, the `input` given to the engine and the `expected` result:

```json
{
	"name": "partials do not trigger an increase",
	"input": {
		"exercise": { "exercise": "dumbbell-bench-press", "sets": 1, "repRange": [6, 8] },
		"rules": [
			{ "when": { "declines": 2 }, "then": { "weight": "hold", "flag": "decline" } },
			{
				"when": { "allSetsAtLeast": "range.max" },
				"then": { "weight": "increase", "aimReps": "range.min" }
			},
			{ "then": { "weight": "hold", "aimReps": "last+1" } }
		],
		"equipment": "dumbbells",
		"position": 1,
		"history": [
			{
				"sets": [
					{
						"exercise": "dumbbell-bench-press",
						"equipment": "dumbbells",
						"position": 1,
						"isWarmup": false,
						"weightKg": 32,
						"fullReps": 7,
						"partialReps": 2
					}
				]
			}
		],
		"availableWeightsKg": [30, 32, 34]
	},
	"expected": { "kind": "target", "weightKg": 32, "aimReps": 8 }
}
```

## Prove that an engine matches

1. Take the JSON files from the same commit as the Ironaut server you're matching
2. Write a test that reads every file in the folder, so that a new file is picked up
3. For each case, give `input` to your engine
4. Compare the result with `expected` exactly: the same `kind`, and the same fields with no extra ones. A result with no message has no `flag` field at all
5. Pass all of them. There are no optional cases

`weightKg` is always copied from the history or from `availableWeightsKg`, never calculated, so compare it with `==`. Inside the engine, treat weights within 0.000001 kg as the same weight.

The cases assume a valid [rule list](progression.md). What your engine does with an invalid one is up to you.

To check Ironaut's own engine against them, run `bun run test src/lib/rules`.

## Warm-ups and messages

Two other files define behaviour that every client shares. Each explains itself in its `description`.

| File                                                             | Covers                                        |
| ---------------------------------------------------------------- | --------------------------------------------- |
| [`src/lib/warmups/cases.json`](../../src/lib/warmups/cases.json) | Working out warm-up weights                   |
| [`src/lib/voice/cases.json`](../../src/lib/voice/cases.json)     | Filling in placeholders, and showing kg or lb |

A client that works out targets and shows them on a device should pass all three.
