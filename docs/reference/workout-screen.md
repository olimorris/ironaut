# Workout screen

These components apply only to the screen that shows one set at a time. The [screen with the whole workout on one page](../guide/working-out.md#the-whole-workout-on-one-page) doesn't use them, except for the length of the `rest` [`timer`](#timer).

`screens.workout` in a [setup](setup-format.md) is a list of components, drawn in order. A setup can add, remove, reorder, resize and recolour them. It can't make new ones, and it never holds CSS or HTML.

```json
{
	"screens": {
		"workout": [
			{ "component": "cue", "position": "top" },
			{ "component": "target", "size": "large", "wording": "Beat {weight} x {aimReps}" },
			{ "component": "last-time", "sessions": 3 },
			{ "component": "warmup-list", "open": true },
			{ "component": "weight-stepper", "size": "medium" },
			{ "component": "rep-stepper", "size": "large", "start": "aimReps", "colour": "accent" },
			{ "component": "extra-reps", "shown": true },
			{ "component": "timer", "kind": "rest", "seconds": 180, "autoStart": true },
			{ "component": "up-next", "shown": true, "colour": "muted" },
			{ "component": "done-button", "size": "large", "position": "bottom" }
		]
	}
}
```

## What every screen needs

A valid setup has:

- `rep-stepper`
- `done-button`
- `weight-stepper` or `target`. With no `weight-stepper`, tapping the target changes the weight

**Undo**, **Swap**, **Equipment** and **Finish** are always there, so they aren't listed.

The load picture isn't listed either. It comes with the weight control: directly above the first `weight-stepper`, or, on a screen without one, above the first `target`. It shows the weight that will be logged on the equipment in use:

- a barbell with your plates on your bar, or a message when your plates can't make the weight
- a dumbbell, or a machine or cable's weight stack
- "Bodyweight", with no picture

With no usable weight, or no equipment, there's no picture.

If the app is ever given a broken screen, it leaves out what it can't draw and adds back any control needed to log a set.

## Shared options

Every component has `component`, its name, and can have `colour`:

| Option   | Values                       | Left out  |
| -------- | ---------------------------- | --------- |
| `colour` | `default`, `accent`, `muted` | `default` |

The names pick from Ironaut's own colours, for light and dark.

Where a component has `size`, it's `small`, `medium` or `large`, and `medium` if left out. Where it has `position`, it's `top`, `inline` or `bottom`, and `inline` if left out. `inline` keeps the component's place in the list. `bottom` stays at the foot of the screen while the rest scrolls.

Only the options listed for a component are allowed on it.

## `target`

The weight and reps to beat.

| Option    | Values                                               | Left out               |
| --------- | ---------------------------------------------------- | ---------------------- |
| `size`    | A size                                               | `medium`               |
| `wording` | Text, with the [placeholders](setup-format.md#voice) | `{weight} x {aimReps}` |

With no history it says "Enter a starting weight".

## `last-time`

Earlier results for this exercise on this equipment, newest first.

| Option     | Values    | Left out |
| ---------- | --------- | -------- |
| `sessions` | 1 or more | 1        |

## `warmup-list`

The [warm-up](setup-format.md#warmups) weights and reps.

| Option | Values          | Left out           |
| ------ | --------------- | ------------------ |
| `open` | `true`, `false` | `false`, collapsed |

It takes no space when the exercise has no warm-up sets.

## `weight-stepper`

Changes the weight. Its buttons move to the next weight down or up on the equipment, and any weight can be typed.

| Option | Values | Left out |
| ------ | ------ | -------- |
| `size` | A size | `medium` |

It starts at the weight used for the set before, or else the target.

## `rep-stepper`

Records full reps.

| Option  | Values                    | Left out    |
| ------- | ------------------------- | ----------- |
| `size`  | A size                    | `medium`    |
| `start` | `"aimReps"`, or 0 or more | `"aimReps"` |

## `extra-reps`

Records partials and rest-pause reps, apart from full reps. [Rules never count them](progression.md#reps).

| Option  | Values          | Left out |
| ------- | --------------- | -------- |
| `shown` | `true`, `false` | `true`   |

## `timer`

A countdown. It makes no sound and sends no notification.

| Option      | Values               | Left out                           |
| ----------- | -------------------- | ---------------------------------- |
| `kind`      | `rest`, `rest-pause` | `rest`                             |
| `seconds`   | 1 or more            | 120 for rest, 15 for rest-pause    |
| `autoStart` | `true`, `false`      | `false`, so it waits for **Start** |

With `autoStart`, it starts when a set is saved.

The one-page screen uses the `seconds` of the first `rest` timer for [an exercise with no `restSeconds`](setup-format.md#notes-rests-and-supersets), and for a rest started by hand. It doesn't use `autoStart`: there, ticking a set starts the rest.

## `cue`

A coaching message from [`voice`](setup-format.md#voice).

| Option     | Values     | Left out |
| ---------- | ---------- | -------- |
| `position` | A position | `inline` |

It takes no space when there's nothing to say. Without it, no messages show.

## `up-next`

The next exercise.

| Option  | Values          | Left out |
| ------- | --------------- | -------- |
| `shown` | `true`, `false` | `true`   |

## `done-button`

Saves the set.

| Option     | Values     | Left out |
| ---------- | ---------- | -------- |
| `size`     | A size     | `medium` |
| `position` | A position | `inline` |
