# Ironaut v1 spec

Dec 31, 2026 · @Oli Morris

Ironaut is a self-hosted strength training app that each user’s own agent can reshape. Each user’s customisations are stored in one JSON setup file on the server. The app downloads and validates the file, then runs it without AI during a workout.

## Principles

Ironaut is malleable software: people can reshape it to fit how they train, without forking it. The idea builds on Ink & Switch’s essay, [Malleable software](https://www.inkandswitch.com/essay/malleable-software/).

1. **Good defaults.** The app works well without an agent.
2. **Config only.** Agents change a documented file and never edit the app’s code.
3. **The agent writes the rules and the app runs them.** Workouts need neither AI nor a connection.
4. **You approve every change.** You can preview it first and undo it later.
5. **Your setup is yours.** It’s readable, can be exported and is kept when Ironaut updates.

## Scope

Version 1 is a self-hosted web app, used mostly on a phone.

**Included**

- Programmes by day, run in rotation rather than fixed to weekdays
- Exercise library, plus custom exercises
- Set logging, warm-ups and timers
- Next-session targets from progression rules
- Offline workouts
- Agent access through MCP
- Setup import and export

**Later**

- Built-in AI chat, using the user’s own API key
- iPhone app
- Concept2 import
- A gallery of shared setups

**Left out**

- Streaks, badges and social features
- Nutrition and bodyweight, which belong in Macronaut
- New components written by an agent

The assumed stack matches Macronaut: SvelteKit, SQLite with Drizzle, and one container behind Caddy.

## Architecture

The server stores the setup and workout history. The app keeps a local copy of the setup and recent history.

![Diagram: Your agent proposes, you approve, the app runs it (Ironaut architecture)](images/chart-7355e7dd6ad80cc2.png)

+ Your server
  + Proposal · checked and previewed
  + Active setup (highlighted) · one JSON file, versioned
  + Workout history · every logged set
+ Your agent · Claude or any other
+ Ironaut app · works offline · web, then iPhone
+ Your agent → Proposal: proposes
+ Proposal → Active setup: you approve
+ Active setup → Ironaut app: setup
+ Ironaut app → Workout history: sets
+ Workout history → Your agent: reads history

## The setup file

A setup is one JSON document with five parts. The server stores every approved revision and publishes a JSON Schema that describes the format.

| Part | What it controls |
| --- | --- |
| `programme` | Days, rotation, exercises, sets and rep ranges |
| `progression` | Rules that set the next target |
| `warmups` | Warm-up steps before working sets |
| `voice` | Prompts, cues and messages |
| `screens` | Which components appear, their order and their style |

This shortened example is a Heavy Duty push day:

```json
{
  "schema": "ironaut/1",
  "name": "Heavy Duty PPL",
  "programme": {
    "rotation": ["push", "pull", "legs"],
    "minRestDays": 1,
    "days": {
      "push": {
        "name": "Push",
        "exercises": [
          {
            "exercise": "dumbbell-bench-press",
            "sets": 1,
            "repRange": [6, 8],
            "toFailure": true,
            "warmup": "two-step",
            "progression": "double"
          }
        ]
      }
    }
  },
  "warmups": {
    "two-step": [
      { "percent": 50, "reps": 6 },
      { "percent": 70, "reps": 3 }
    ]
  },
  "progression": {
    "double": [
      { "when": { "declines": 2 }, "then": { "weight": "hold", "flag": "decline" } },
      { "when": { "allSetsAtLeast": "range.max" }, "then": { "weight": "increase", "aimReps": "range.min" } },
      { "then": { "weight": "hold", "aimReps": "last+1" } }
    ]
  },
  "voice": {
    "beforeSet": "{weight} for {aimReps}. Control the negative.",
    "decline": "Two sessions down on {exercise}. Check your recovery."
  },
  "screens": {
    "workout": [
      { "component": "target", "size": "large" },
      { "component": "last-time" },
      { "component": "rep-stepper" },
      { "component": "done-button", "size": "large" }
    ]
  }
}
```

To make setups safe to share, the file excludes:

- Workout history and current weights
- Gym equipment and its weight increments
- API keys and other secrets

## Progression rules

The app picks the next target by reading a rule list from top to bottom and using the first match. The last rule has no condition, so the app can always set a target.

Rules can’t contain scripts. Version 1 supports these conditions and results:

| Type | Supported |
| --- | --- |
| Conditions | Every set reached a rep count, any set fell short of one, a number of consecutive declines, sessions at this weight |
| Results | Hold, increase or reduce weight, set a rep aim, raise a flag |

These terms mean the same in every setup:

- **Increase** means the next weight available on that equipment. A rule can’t jump further in one session, though the user can still type any weight.
- **Reps** means full reps. Partials and rest-pause reps are recorded separately and never trigger progress.
- **Decline** means a lower weight, or fewer full reps at the same weight. Fewer reps after a weight increase isn’t a decline.
- **Comparable sessions** use the same exercise, the same equipment and the same place in the workout. Others are kept in the history but don’t count towards a decline.

With no history, the app asks for a starting weight.

## Workout screen

An agent can add, remove, reorder, resize and restyle components. It can’t create new ones in version 1.

| Component | Purpose | Options |
| --- | --- | --- |
| `target` | Weight and reps to beat | Size, wording |
| `last-time` | Previous result on this equipment | One session or several |
| `warmup-list` | Warm-up weights and reps | Open or collapsed |
| `weight-stepper` | Change the weight | Size |
| `rep-stepper` | Record full reps | Size, starting value |
| `extra-reps` | Record partials and rest-pause reps | Shown or hidden |
| `timer` | Rest or rest-pause countdown | Length, automatic start |
| `cue` | Coaching message from `voice` | Position |
| `up-next` | The next exercise | Shown or hidden |
| `done-button` | Save the set | Size, position |

Some behaviour is locked so that every setup can log a set reliably:

- A workout screen must include a way to enter weight and reps, and a way to save. If a setup hides the weight stepper, tapping the target edits the weight.
- Undo, swap exercise and finish workout are always reachable.
- Text contrast and touch targets can’t go below accessible minimums.
- Styles use named colours and sizes, never CSS or HTML.

## Changing a setup

Agent changes follow these steps:

1. **Propose.** The agent sends a change against a specific revision. If the setup has changed since that revision, the server rejects the proposal and returns the current one.
2. **Validate.** The server checks the schema, the exercise names, the rules and the locked screen behaviour. Errors name the exact field, so the agent can fix them.
3. **Preview.** Rule changes are replayed over the last 10 sessions: “this would have set 34 kg instead of 32 kg”. Screen changes show the new layout.
4. **Approve.** The user sees a plain-English summary in the app and accepts or rejects the change. Accepted changes go live.
5. **Undo.** Any earlier revision can be restored in one tap.

The app downloads a new revision when it has a connection. A workout in progress keeps the revision it started with.

If a downloaded file is invalid, the app keeps the last working one. Updates to Ironaut migrate older setups on the server and save the result as a new revision.

## Agent access

Any MCP-capable agent can connect. A built-in chat would later use these same tools.

| Tool | What it does |
| --- | --- |
| `get_schema` | Returns the setup format, components and rule options, with examples |
| `get_setup` | Returns the active setup and its revision |
| `propose_change` | Submits a change for validation |
| `preview_change` | Returns the replay for a proposal |
| `search_exercises` | Finds exercises and their IDs |
| `create_exercise` | Adds a custom exercise |
| `read_history` | Returns sessions and sets for a date range or exercise |
| `log_workout` | Records a workout the user describes |

Agents have no approve tool. There are two access levels: read only, or read and propose. Logging workouts and creating exercises need the second level.

To handle “I’m following Mike Mentzer, can you create a programme for me?”, the agent asks about equipment and training days, reads the schema, finds the exercises and submits one proposal.

## Workout data and offline sync

History is stored in SQLite, separately from the setup. Changing or deleting a setup doesn’t affect it.

Each set records:

- An ID created on the device
- Session, exercise and equipment
- Position in the workout
- Weight in kilograms, with display units a user preference
- Full reps, partials and rest-pause reps
- Whether it was a warm-up, and whether it reached failure
- Setup revision and completion time

A set is saved on the device when the user taps done, then sent when there is a connection. The device-made ID means a retry can’t create a duplicate. If the same set is edited on two devices, the latest edit wins and the earlier one is kept in an edit log.

The app works out targets on the device, using the downloaded setup and a local copy of recent history. The server uses the same rule engine for previews, so both always give the same answer.

## iPhone app

The later iPhone app will be native and point at the user’s own server, paired by scanning a QR code. Version 1 needs to support that:

- Setups describe components, never HTML or CSS, so a native app can render them.
- The app uses a documented, versioned API for everything it does.
- Rule behaviour is defined by shared test cases, so a Swift version can prove it matches.

Apple’s [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) affect the design. Rule 2.5.2 bars downloading code that adds or changes features, which supports using config. Rule 4.2 rejects repackaged websites. Rule 2.1 asks for a demo account with a live backend, so a public demo server will be needed for review.

## Build order

1. Setup schema, default setup and validator
2. Rule engine with shared test cases
3. Workout screen rendered from the setup, working offline
4. Sync, history and equipment
5. Revisions, preview, approval and undo
6. MCP server
7. Import, export and public documentation

Version 1 is ready when all of these pass:

- [ ] A new user can complete and log a workout without connecting an agent
- [ ] A full workout can be logged in flight mode and syncs once, with no duplicates
- [ ] An agent can create a Heavy Duty programme from one conversation, using only the MCP tools
- [ ] The same app runs a 5x5 programme with a different screen and no code changes
- [ ] A broken setup can’t stop a workout or lose a set
- [ ] A user can undo any setup change in one tap
- [ ] An exported setup works on another server and contains no personal data

## Open questions

- **Is choosing from fixed components malleable enough?** This spec says yes for version 1. Agent-made components would offer more freedom, but make logging less reliable and App Store approval harder.
- **Should built-in AI chat wait until after version 1?** This spec says yes, because users can connect their own agent in version 1.
- **Can a user turn off approval for small changes?** Wording and colours are low risk. Progression rules aren’t.
- **Does one server support several people?** Adding accounts later would mean migrating existing data, so the database should include a user ID from the start even if version 1 has one user.
- **What is the default setup?** Push, Pull, Legs with double progression is the working assumption.
- **Which licence will it use?**
