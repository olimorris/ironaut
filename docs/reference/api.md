# API

The routes under `/api/v1/` read and write one person's setup, history, equipment and exercises. Agents don't use them: they connect to `/mcp`, as [Use an AI agent](../guide/agents.md) describes.

## Rules for every route

**Signing in.** Routes need the same session cookie as the web app, which signing in at `/sign-in` sets. There's no sign-in route in the API yet. Keys and app tokens don't open it. Signed out, a route answers 401. You only ever reach your own data, and someone else's item gets the same 404 as one that doesn't exist.

**Requests.** Send bodies as JSON with `Content-Type: application/json`. A `POST`, `PATCH` or `DELETE` with no content type, such as a `DELETE` with no body, or with a form or plain text one, must send an `Origin` header with the server's own address, or it gets a 403.

**Replies.** JSON. Weights are in kg, whichever unit the person views. Times are UTC, such as `2026-12-31T18:30:00.000Z`, and dates are like `2026-12-31`. Replies carry `x-ironaut-account`, the ID of the signed-in account, and `cache-control: private, no-store`.

**Errors.** `{ "message": "..." }`, in plain words. Check the status first: an unknown path, an unsupported method or a crash can answer in HTML or plain text.

| Status | Meaning                                                                                                                                                   |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | Bad input. Also has `field`, such as `weights.stepKg` or `body`. [Exercise routes](#exercises) differ, and [History](#deleted-workouts) has one more kind |
| 401    | Not signed in                                                                                                                                             |
| 403    | Refused: see **Requests** above, and [History](#history)                                                                                                  |
| 404    | No such item                                                                                                                                              |
| 409    | Out of step. The route says how                                                                                                                           |
| 413    | A setup file over 1 MB                                                                                                                                    |
| 415    | The content type isn't `application/json`                                                                                                                 |
| 422    | A setup that isn't valid, with `errors`: a list of `{ "path", "message" }`                                                                                |

Unknown fields in a request body are refused.

**Versions.** Within v1, changes only add: a new route, a new optional request field, a new reply field or a new value in a list. Ignore reply fields you don't know, and cope with values you don't know. Anything that would break a client gets `/api/v2/`.

## Setups

A setup can be read and proposed here, but **no route accepts, rejects or restores one**. The person does that in the app.

Reading a setup for the first time saves the default setup as revision 1. If the person deletes all their training data, the default setup becomes the next revision and the earlier ones are gone, so the lowest number isn't always 1.

### `GET /api/v1/setups/current`

The setup in use: `revision`, `createdAt` and `setup`, which is in the [setup format](setup-format.md).

```json
{
	"revision": 3,
	"createdAt": "2026-12-31T18:30:00.000Z",
	"setup": {
		"schema": "ironaut/1",
		"name": "Squats",
		"programme": {
			"rotation": ["a"],
			"days": {
				"a": {
					"name": "Day A",
					"exercises": [
						{
							"exercise": "barbell-squat",
							"sets": 3,
							"repRange": [5, 5],
							"progression": "hold"
						}
					]
				}
			}
		},
		"warmups": {},
		"progression": { "hold": [{ "then": { "weight": "hold" } }] },
		"voice": {},
		"screens": {
			"workout": [
				{ "component": "weight-stepper" },
				{ "component": "rep-stepper" },
				{ "component": "done-button" }
			]
		}
	}
}
```

### `GET /api/v1/setups/revisions`

`{ "revisions": [{ "revision", "createdAt" }] }`, newest first.

### `GET /api/v1/setups/revisions/{revision}`

One revision, shaped like `current`. An old one can be in an older [format](setup-format.md#format-versions). 404 if there's no such revision.

### `GET /api/v1/setups/proposals`

`{ "proposals": [...] }`, newest first. Each has:

| Field          | What it is                                                                          |
| -------------- | ----------------------------------------------------------------------------------- |
| `id`           | A number                                                                            |
| `status`       | `waiting`, `approved` or `rejected`                                                 |
| `baseRevision` | The revision it would replace                                                       |
| `createdAt`    | When it was made                                                                    |
| `decidedAt`    | When it was accepted or rejected, or `null`                                         |
| `isOutOfDate`  | True if it's waiting but can only be rejected, because the setup or format moved on |

### `POST /api/v1/setups/proposals`

Send the whole new setup as `setup`, and as `baseRevision` the revision it was written for.

- **201**: the proposal, as `GET /api/v1/setups/proposals/{id}` returns it
- **409**: `baseRevision` isn't current. The reply has `current`, the revision to work from
- **422**: the setup isn't valid, with `errors`. Nothing is saved

### `GET /api/v1/setups/proposals/{id}`

One proposal: the fields in the list above, plus `setup`, `changes` (plain English sentences) and `exercisesToAdd` (the custom exercises that accepting an import would add). 404 if there's no such proposal.

### `GET /api/v1/setups/proposals/{id}/replay`

What the proposal would have done over the last 10 sessions. It changes nothing. Sentences use the person's unit.

| Field          | What it is                                                                                                                                |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `outcome`      | `targetsDiffer`, `sameTargets`, `nothingCompared`, `noHistory` or `setupUnreadable`                                                       |
| `summary`      | The outcome as a sentence                                                                                                                 |
| `sessionCount` | Sessions replayed                                                                                                                         |
| `differences`  | Each target that would differ: `sessionId`, `date`, `exercise`, `exerciseName`, `equipment`, `position`, `active`, `proposed`, `sentence` |
| `newExercises` | `exercise`, `exerciseName`, `firstDone` and `sentence`. `firstDone` is `null` if the proposal adds an exercise that was never done        |
| `notCompared`  | Exercises whose equipment was removed, with a `sentence`                                                                                  |

`active` and `proposed` have a `kind`: `target` (with `weightKg`, `aimReps` and perhaps `flag`), `startingWeightNeeded` or `notInSetup`.

404 if there's no such proposal.

### `GET /api/v1/setups/active/export`

The setup in use as an [export file](setup-format.md#export-files), offered as a download. 409 if it's saved in a format this server can't read.

### `POST /api/v1/setups/import`

The body is an export file, sent as it is. **201** with a proposal. 400 if it isn't JSON, 413 if it's over 1 MB, 415 for another content type, and 422 if it isn't a valid export, with up to 20 `errors`. A refused file saves nothing.

## History

The client makes the IDs, as lowercase UUIDs, so that sending something again adds nothing.

A request that sends history can name the account that logged it in `x-ironaut-logged-by`. If someone else is signed in, nothing is saved and it gets a 403. This applies to the three `POST` routes here.

A **session** is:

```json
{
	"id": "0b6f3b6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
	"date": "2026-12-31",
	"startedAt": "2026-12-31T18:30:00.000Z",
	"setupDay": "push"
}
```

`date` is the day where the person was. `setupDay` is a day's key in their setup. Two kinds of workout have a name there instead, which needn't match a day: an imported one has the name it was imported with, and one started with no exercises has `Unplanned workout`.

A **set** is:

```json
{
	"id": "5d2c9a10-7f3e-4b21-9c64-2a8e1f0d3b77",
	"sessionId": "0b6f3b6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
	"exercise": "barbell-squat",
	"equipment": "d41f",
	"position": 1,
	"weightKg": 100,
	"fullReps": 5,
	"partialReps": 0,
	"restPauseReps": 0,
	"isWarmup": false,
	"reachedFailure": false,
	"setupRevision": 3,
	"completedAt": "2026-12-31T18:35:00.000Z"
}
```

Every field is required. `equipment` is the ID of a piece of equipment, `position` is the exercise's place in the workout from 1, and `weightKg` is 0 to 2000. The server doesn't check that the exercise, equipment or revision exists, so that a set logged offline isn't lost.

### Deleted workouts

A person can delete all their workouts in the app. From then on, the three `POST` routes refuse anything new from that moment or before: a session by its `startedAt`, a set by its `completedAt` and a change by its `editedAt`. Nothing is stored, and the reply is a **400** with the time of the deletion in `workoutsClearedAt`:

```json
{
	"message": "This is from before you deleted your workouts, so it wasn't saved.",
	"field": "startedAt",
	"workoutsClearedAt": "2026-12-31T18:30:00.000Z"
}
```

Delete your own copy of what you sent, and don't send it again. If it was a session, delete its sets too. Something that's already stored still gets its usual 200.

### `GET /api/v1/sessions`

Takes `?from=2026-12-01&to=2026-12-31`, both days included, or `?exercise=barbell-squat`, not both. Replies `{ "sessions": [...] }`, oldest first, each with its `sets` in the order done. For an exercise, only its sets. Removed sets are left out.

### `POST /api/v1/sessions`

Send a session. **201** if it's new, **200** with the stored one if the ID was sent before.

### `POST /api/v1/sets`

Send a set, after its session. **201** if new, **200** with the stored set if the ID was sent before, with `"isRemoved": true` if it has since been removed. **409** only ever means the session isn't stored: send it, then the set again.

### `GET /api/v1/sets/edits`

Takes `?set={id}`. Replies `{ "versions": [{ "set", "isRemoved", "editedAt" }] }`: the version in use first, then from latest to earliest. `editedAt` is `null` for the set as first sent. 404 if there's no such set.

### `POST /api/v1/sets/edits`

Corrects, removes or puts back a set:

| Field       | What it is                                                  |
| ----------- | ----------------------------------------------------------- |
| `id`        | A new UUID for this edit, not the set's                     |
| `editedAt`  | When the person made it                                     |
| `isRemoved` | `true` to remove the set, `false` to keep it or put it back |
| `set`       | The whole set as it should be                               |

**201**, or **200** if the edit was sent before. Replies `{ "set", "isRemoved" }` as the set is now. The latest edit wins, so that can differ from what you sent. **409** as for `POST /api/v1/sets`.

## Equipment

A piece is `{ "id", "name", "type", "weights" }`. `type` is `barbell`, `dumbbell`, `machine`, `cable` or `bodyweight`. `weights` is either a range or a list:

```json
{ "lowestKg": 20, "highestKg": 200, "stepKg": 2.5 }
```

```json
{ "listKg": [5, 7.5, 12] }
```

A barbell also has `barKg`, what the bar weighs on its own, from 0 to 2000. It's 20 if the person hasn't entered one. Other types don't have it.

A piece has at most 1,000 weights, and a name of up to 100 characters. Reading equipment for the first time gives the person one piece of each type.

### `GET /api/v1/equipment`

`{ "equipment": [...] }`, oldest first. Removed pieces are left out.

### `POST /api/v1/equipment`

Send `name`, `type` and `weights`, and `barKg` if you like. **201** with the piece. `barKg` for any type but `barbell` gets a 400.

### `PATCH /api/v1/equipment/{id}`

Send any of `name`, `weights` and `barKg`. A piece keeps its type, and only a barbell takes `barKg`: others get a 400. **200** with the piece, or 404.

### `DELETE /api/v1/equipment/{id}`

Removes a piece from use. History keeps referring to it. **204**, or 404.

## Exercises

An exercise is `{ "id", "name", "equipment", "mainMuscles", "secondaryMuscles", "isCustom", "isHidden" }`. [Export files](setup-format.md#export-files) lists the equipment types and muscles.

Bad input on these routes gets a 400 with `message` and `errors`, a list of `{ "path", "message" }`, instead of `field`. A body that isn't JSON gets that 400 too, not a 415.

### `GET /api/v1/exercises`

Takes `?q=dumbbell+chest`. Every word must start a word in the name, muscles or equipment. Replies `{ "exercises": [...] }`, built-in ones and the person's own, without hidden ones. With no `q`, it returns them all.

### `POST /api/v1/exercises`

Send `requestId` (any text up to 100 characters, new for each exercise), `name`, `equipment`, `mainMuscles` and, if you like, `secondaryMuscles`. **201** with `{ "exercise" }`, or **200** with the one already made for that `requestId`.

### `PATCH /api/v1/exercises/{id}`

Send `name`, `isHidden` or both, for the person's own exercise. **200** with `{ "exercise" }`, 400 for a built-in one, or 404.

## Offline download

### `GET /api/v1/offline`

Everything a device needs to run workouts without a connection, read in one go:

| Field               | What it is                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `accountId`         | Whose it is                                                                                                                     |
| `currentSetup`      | `{ "revision", "setup" }`. Validate it before you use it                                                                        |
| `exercises`         | All of them, hidden ones too                                                                                                    |
| `equipment`         | As `GET /api/v1/equipment`                                                                                                      |
| `platesKg`          | The sizes of plate the person has, heaviest first, or the defaults if they haven't entered any: 25, 20, 15, 10, 5, 2.5 and 1.25 |
| `weightUnit`        | `kg` or `lb`                                                                                                                    |
| `history`           | Sessions with sets, oldest first: enough to work out the same next targets and day as all of it                                 |
| `workoutsClearedAt` | When the person last [deleted all their workouts](#deleted-workouts), or `null`. Delete your copies from before then            |
