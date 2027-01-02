---
date: 2026-12-31
topics: ["offline", "history"]
paths: ["src/lib/offline/**", "src/lib/server/offline/**", "src/routes/api/v1/offline/**", "src/lib/workout/*.ts"]
amends: [28, 34]
amended_by: [36, T107b, T131, T134]
---

# The device keeps one downloaded copy of what workouts need, with history chosen by what the rules can count

## Context

Someone should be able to start and finish a workout with no signal, with the targets they'd get online. The [v1 spec](../spec/ironaut-v1.md) asks for "a local copy of recent history" without saying how much. Rules can count declines, and sessions at one weight, back through any number of sessions. 0034 kept only what a workout that was already open needed.

## Decision

**What the device keeps**

- One copy of the exercises (built-in and custom), equipment, unit and needed history, plus the last working setup and its revision. All of it comes from `GET /api/v1/offline`, in one reply
- `src/lib/workout/storage.ts` keeps it with the other private data (see 0034). A workout in progress keeps its own setup, and uses the copy for the rest
- The setup is checked against the exercises in the same reply. If it's broken, the last working one stays, the rest is saved, and Today says so
- The copy also lists the sets the server had confirmed before it was asked. If one isn't in the history that came back, it was removed or isn't needed, so the device's own record of it doesn't count offline

**How much history**

The server picks whole sessions, so the choice can change without a new version of the app:

- the latest 30 with sets, or as many as the rotation has days, for the next day and rest days
- for each exercise on each piece of equipment, the latest 10, and further back to where its run at one weight ends, and where its run of declines ends in each place it's been done
- the last session with each exercise, which decides its equipment

The rules look no further back than the ends of those runs, so targets match whatever setup is used, including an older one that a workout started with. A test compares them with targets from all of the history.

**When it refreshes**

- When the app opens or comes back to the front, when the connection returns, and whenever a page gets new data, which includes after a change such as approving a setup. One refresh runs at a time, across tabs
- The new copy and setup replace the old in one transaction, or not at all. A refresh never touches sets, sessions or the workout in progress
- The device forgets a finished workout only once the server has it and the copy takes it into account

**When the account changes**

- 0034's rules apply: the copy goes with the other private data, and unsent sets stay for their own account. The owner is noted before the server is asked, so a reply from before a change is refused

**What this changes**

- In 0034, the workout page's data is no longer kept separately, a workout doesn't have to have been opened online, and starting one works offline. `WORKOUT_DATA_FORMAT` is now `SAVED_DATA_FORMAT`, to raise when `SavedData` changes
- In 0028, the server's reply alone no longer removes a finished workout from the device. Today also doesn't keep a new setup that uses an exercise the copy lacks, until a refresh brings both

## Alternatives rejected

- **A fixed number of recent sessions or days**: it misses an exercise that's done rarely, and a rule that counts further back
- **All the history**: it grows for years, and it's downloaded often
- **Counting back only as far as the current setup's rules ask**: a workout in progress can be using an older setup
- **Separate requests to the existing routes**: a setup could arrive without the exercise it uses, and be refused
- **Keeping the workout page's data as well**: two copies of the same thing would disagree
- **Refreshing only when the app opens**: a setup approved just before losing signal wouldn't be on the device

## Consequences

- An exercise always done at one weight, such as with bodyweight alone, keeps all its sessions
- A new kind of rule that looks at history has to be added to `src/lib/server/offline/needed-history.ts`
- Offline, the workout screen's "last time" can show fewer sessions than a setup asks for, if that's more than 10
- A device needs one refresh before a workout can start or carry on offline. An update that raises the format number means one more
