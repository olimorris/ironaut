# Import your workouts from Strong

You can bring the workouts you logged in the Strong app into Ironaut. Importing needs a connection.

## Export from Strong

These steps follow [Strong's help page](https://help.strongapp.io/article/235-export-workout-data), which was last updated in 2021, so your version of Strong may differ.

1. In Strong, open the app's **Settings**
2. Choose **Export Strong Data** on an iPhone, or **Export Data** on Android
3. Save the file somewhere your browser can open it, such as the Files app on an iPhone

Leave the file as Strong wrote it.

## Import into Ironaut

1. In Ironaut, go to **Settings**, then **Import from Strong**
2. Choose the file, and say whether its weights are in **kg** or **lb**. This is the unit you used in Strong. It doesn't change your unit in Settings
3. Check the exercises. Names that Ironaut couldn't match come first. For each of those, pick an exercise, add it as a new one or leave it out. You can also change any match
4. Read what will happen: how many workouts and sets will be added, their dates and what's left out. The heaviest set is shown so that you can spot the wrong unit
5. Press **Import**, then **See History**

Nothing is stored before you press **Import**, including new exercises. If you leave the page first, you start again.

Times in the file are read in the time zone of the device you import from. A workout with the same name as a day in your setup is counted as that day.

If the connection drops while you're on the page, try again once it's back. Nothing is added twice, even if the first try was saved.

## Import again later

Export a newer file and follow the same steps. Only the new workouts are added.

- A workout is recognised by its date, start time and name. If you rename it or change its time in Strong, it's added again beside the old one
- A workout that's already in Ironaut isn't changed, so your corrections and removed sets stay. Changes you made to it in Strong don't come across
- A workout you logged in both Strong and Ironaut appears twice
- Exercises you added are matched by name again. Other choices, such as a changed match or a name you left out, are made again
- An exercise you left out isn't added later to workouts that were already imported

## What doesn't come across

- How long each workout took. Each set is recorded at the workout's start time
- Sets with only a distance or a time and no reps, and the distance or time on other sets
- Rest timers
- Notes on sets and workouts, and RPE
- The drop set mark. Drop sets are imported as working sets. Warm-up sets and sets to failure keep their marks
- Rows that can't be read, such as one with no date. The page lists them before you import
- Routines and templates. Only your logged workouts are read, and your setup isn't changed

A workout with every exercise left out isn't added.

## If the file is refused

- **This isn't a Strong export Ironaut can read:** it needs the columns `Date`, `Workout Name`, `Exercise Name`, `Set Order`, `Weight` and `Reps`. Newer versions of Strong may name them differently, and Ironaut can't read those files yet
- **A set is over 2000 kg:** check that you picked the right unit, or leave that exercise out
- **The file is too big:** split it in a spreadsheet into smaller files that each keep the heading row, and import them one at a time. Keep all the rows of a workout in the same file. Running Ironaut from source, set `BODY_SIZE_LIMIT=2M`
