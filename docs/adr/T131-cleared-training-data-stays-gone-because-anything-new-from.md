---
date: 2027-01-01
topics: ["history", "offline", "setup"]
paths: ["src/lib/server/training-data/**", "src/lib/server/history/from-device.ts", "src/lib/server/history/cleared-at.ts", "src/lib/server/*/delete-all.ts", "src/lib/offline/**", "src/lib/workout/storage.ts", "src/routes/api/v1/sessions/**", "src/routes/api/v1/sets/**"]
amends: [13, 14, 16, 17, 34, 35, 36, T112]
---

# Cleared training data stays gone because anything new from before the clear is refused, going by time

## Context

A person can delete their workouts, or all their training data, and keep their account. Their devices hold copies: a workout in progress, sets that wait to be sent (see 0036) and a downloaded copy of history (see 0035). A device can be offline at the clear and come back days later. It mustn't bring anything back, but what its owner has done since then has to survive.

## Decision

**The rule**

- The server keeps the time of each person's last clear in `users.workouts_cleared_at`, by its own clock. It's set in the transaction that deletes, and never goes back
- A new session that started at or before that time is refused. So is a new set done by then, and a new change made by then. What's already stored gets its usual answer
- A workout that started before the clear is cleared whole, including sets done in it afterwards
- The rule is only for what devices send to `/api/v1/sessions`, `/api/v1/sets` and `/api/v1/sets/edits` (`src/lib/server/history/from-device.ts`). The Strong import and `log_workout` add old workouts on purpose
- A refusal is a 400 with a `message` and `workoutsClearedAt`. Versions of the app from before this stop sending at any 400 with a message

**On the device**

- `GET /api/v1/offline` has the same time. The device drops what's from before it in the step that saves the download, and does so at each download, so anything a late tab saved goes too
- A refusal tells the device the same time, and it drops the same things without listing them as refused
- What a tab saves late is checked against the time as it's written
- A change made since the clear to an old workout is kept if the workout's ID is a version 8 UUID. Only the Strong import and `log_workout` make those (see 0032 and T103), so only they can have added it again. The server then decides
- If a device's clock is behind a clear it knows of, its new workouts, sets and changes get times just after the clear

**Who can clear**

- `src/lib/server/training-data/clear.ts` takes the request's cookies and checks the session itself, as `decide.ts` does (see 0014). Nothing under `/api/v1/` or `/mcp` can reach it, and a test fails if something does
- Each folder that owns a table deletes its own rows, in its `delete-all.ts`

**What this changes**

- 0013: equipment, removed pieces too, can be deleted without deleting the person
- 0014: so can setup revisions and proposals. The default setup is then stored at once under the next number, because devices, open editors and proposals all take the higher number as the newer setup
- 0016: a first send can be refused as cleared
- 0017: so can an edit, and a set's log can be deleted without deleting the person
- 0034 and 0036: unsent sets are deleted when their owner clears their data. Otherwise they'd still be kept until they're sent. The user agreed to this exception
- 0035: a refresh can now remove sets, sessions and the workout in progress, if they're from before a clear
- T112: a clear also ends a workout in any order, if it started before the clear. It's dropped with its sets, and not finished. Otherwise only the person still ends it

## Alternatives rejected

- **A counter that goes up at each clear**: a device that was offline can start a valid workout after the clear and before it hears of it. That workout would have the old count and be lost
- **Keeping the IDs of what was deleted**: the server never saw the sets that were still waiting. It would also stop a Strong file from being imported again, because its workouts get the same IDs
- **Numbering setups from 1 again**: the cleared setup has a higher number, so devices would keep it
- **Listing what was cleared as refused**: the person would have to discard, one by one, sets they had already deleted
- **Only dropping what's refused**: the cleared workouts would show until each was sent, and always if nothing was waiting

## Consequences

- If a device's clock is ahead, a workout started just before the clear can count as started after it, and stays
- If a device's clock is behind and it hasn't heard of the clear, a workout started just after it can count as started before, and is dropped
- On a device whose clock is behind a clear it knows of, a rest timer that starts by itself stays at its full length until the clock passes the clear
- Another importer of old workouts has to make its IDs with `uuidFrom`, or changes to its workouts on a device that hasn't heard of a clear are dropped
- Code that reads setup revisions can't assume that there's a revision 1, or one before the earliest
- Backups hold cleared data until they're replaced. Restoring one from before a clear also restores the earlier clear time, and devices go by that again
