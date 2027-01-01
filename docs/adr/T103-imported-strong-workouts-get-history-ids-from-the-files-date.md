---
date: 2027-01-01
topics: ["history", "database"]
paths: ["src/lib/server/strong/**", "src/lib/server/history/id-from-text.ts", "src/lib/strong/read-export.ts"]
amends: [16]
---

# Imported Strong workouts get history IDs from the file's date, time and workout name, which never change

## Context

People moving from Strong import an export file, and may import it again, or a newer one that also holds the old workouts. That mustn't add a second copy, or undo what they've corrected or removed since. The file gives workouts and sets no IDs, and 0016 recognises a repeat only by its ID.

## Decision

This adds to 0016 for workouts imported from Strong. Its rules for devices still apply.

- Each ID is made from a text, with the SHA-256 hash and version 8 UUID form of 0032 (`uuidFrom` in `src/lib/server/history/id-from-text.ts`):
  - The session: `strong_import <date and time> <workout name>`
  - Each set: `strong_import <date and time> <workout name> set <index>`
- The date and time are the file's own local time, written `YYYY-MM-DDTHH:MM:SS`, such as `2026-11-28T12:18:00`, with seconds of `00` if the file has none. No time zone is applied
- The name and the date and time are exactly what `readStrongExport` gives, which trims spaces around the name
- The index counts from 0 through all the sets that `readStrongExport` gives for the workout, including those of exercises that are left out
- So the session of a workout called `Push` then has the text `strong_import 2026-11-28T12:18:00 Push`, and its first set `strong_import 2026-11-28T12:18:00 Push set 0`
- The person's choices of exercise, their time zone and their unit never affect an ID
- These texts, the hash and the way it becomes a UUID never change
- A workout whose session ID is already in the person's history is skipped whole
- A workout with every exercise left out isn't stored

## Alternatives rejected

- **Random IDs**: a second import would add every workout again
- **Using the time in UTC**: importing with another time zone would add every workout again
- **Including the sets or exercise names in the text**: a workout edited in Strong would be added beside the one already imported
- **Adding the missing sets to a workout that's already there**: it would have to tell a set that was left out from one the person has removed, and positions and equipment could disagree with the first import
- **A table of imported files or workouts**: history's IDs already show what was imported

## Consequences

- A workout that's renamed or given another start time in Strong comes in as a new one, beside the old one
- Other changes made in Strong to a workout that was already imported aren't picked up
- An exercise left out the first time isn't added to workouts that are already there. It is included in workouts that weren't stored, including those where everything was left out
- `readStrongExport` has to keep reading dates, times and names as it does now. A change there would add people's workouts again
- A workout that the person also logged in Ironaut or through `log_workout` is added again, because its IDs are different
