# Progression rules

Each exercise in a [setup](setup-format.md) names a list of rules in `progression`. The rules set its next target: a weight and a number of full reps to aim for.

Ironaut reads the list from top to bottom and uses the first rule whose conditions all hold. The last rule has no `when`, so there's always a target. Every other rule must have one.

```json
{
	"progression": {
		"linear": [
			{ "when": { "allSetsAtLeast": 5 }, "then": { "weight": "increase", "aimReps": 5 } },
			{
				"when": { "anySetBelow": 5, "sessionsAtWeight": 3 },
				"then": { "weight": { "reduce": 10 }, "aimReps": 5, "flag": "reduced" }
			},
			{ "then": { "weight": "hold", "aimReps": 5 } }
		]
	},
	"voice": { "reduced": "{exercise} has stalled. Drop to {weight} and build back up." }
}
```

## Conditions

A `when` has one or more of these, and all of them must hold.

| Condition          | Takes                                     | True when                                                        |
| ------------------ | ----------------------------------------- | ---------------------------------------------------------------- |
| `allSetsAtLeast`   | 1 or more, `"range.min"` or `"range.max"` | Every programmed set reached this many full reps                 |
| `anySetBelow`      | 1 or more, `"range.min"` or `"range.max"` | At least one programmed set fell short of this many              |
| `declines`         | 1 or more                                 | There have been at least this many [declines](#decline) in a row |
| `sessionsAtWeight` | 1 or more                                 | At least this many sessions in a row used the latest weight      |

`range.min` and `range.max` are the ends of the exercise's `repRange`.

## Results

| Field     | Required | Values                                                |
| --------- | -------- | ----------------------------------------------------- |
| `weight`  | Yes      | `"hold"`, `"increase"` or `{ "reduce": <percent> }`   |
| `aimReps` | No       | 1 or more, `"range.min"`, `"range.max"` or `"last+1"` |
| `flag`    | No       | A key in `voice`: a message to show                   |

- `hold` keeps the last session's weight, even if the equipment can't be set to it
- `increase` is [the next weight up](#increase)
- `reduce` takes that percentage off, above 0 and below 100, then uses the heaviest weight on the equipment that isn't above the result. If even the lightest is above it, the lightest is used. With no weights listed, the weight stays the same
- `last+1` is one more than the lowest full reps among the latest session's sets at its weight. It can go past the top of the range
- With no `aimReps`, the aim is the bottom of the range

## What the rules look at

The latest session with the same exercise on the same equipment, wherever it was in the workout. If that session has the exercise in more than one place on that equipment, only one place counts: the same place as now, or else the last one. The sets are never pooled.

The session's **weight** is its heaviest working set, and only the working sets at that weight count. So a programmed set that's missing, or was lighter, counts as falling short: an unfinished session can't earn an increase.

Warm-up sets never count. Equipment means one particular piece, so two cable machines each have their own history.

With no history for the exercise on that equipment, the app asks for a starting weight and aims for the bottom of the range.

## What the words mean

These mean the same in every setup.

### Increase

The next weight up that the person's equipment can be set to. A rule can't jump further in one session, though the person can type any weight. If nothing is heavier, or the equipment has no weights listed, the weight stays the same and the rule's rep aim still applies.

### Reps

Full reps. Partials and rest-pause reps are recorded beside them and never count towards a rule.

### Decline

A comparable session that did worse than the one before it: a lower weight, or fewer full reps at the same weight. Reps are the total across the sets at the session's weight, so doing fewer sets can count. Fewer reps after a weight increase isn't a decline.

Any lower weight counts, including one a `reduce` rule asked for. Declines are counted back from the latest comparable session until one that wasn't a decline, so `"declines": 2` needs three sessions: each of the last two worse than the one before.

### Comparable sessions

Sessions with the same exercise, on the same equipment, in the same place in the workout. An exercise often goes worse done third than done first, so moving it starts a new line of comparison.

Only `declines` needs comparable sessions. The other conditions, and `last+1`, use the exercise and equipment in any place, taking [one place from each session](#what-the-rules-look-at). Other sessions stay in history.

## Examples

With this list, a rep range of 6 to 8, one set and dumbbells in 2 kg steps:

```json
{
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
	"voice": { "decline": "Two sessions down on {exercise}. Check your recovery." }
}
```

| Earlier sessions, oldest first  | Next target                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| 32 kg x 7                       | 32 kg x 8                                                                                         |
| 32 kg x 8                       | 34 kg x 6                                                                                         |
| 32 kg x 7, plus 2 partials      | 32 kg x 8                                                                                         |
| 32 kg x 8, then 34 kg x 6       | 34 kg x 7. Fewer reps after an increase is no decline                                             |
| 32 kg x 8, 32 kg x 7, 32 kg x 6 | 32 kg x 6, from the first rule, with its message. With no `aimReps`, it's the bottom of the range |

The [shared test cases](rule-cases.md) pin these readings down.
