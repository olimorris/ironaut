---
date: 2027-01-01
topics: ["history", "offline", "setup"]
paths: ["src/lib/workout/*.ts", "src/lib/server/offline/needed-history.ts"]
amends: [28, 31]
amended_by: [T128, T131]
---

# A workout in any order keeps its own exercises and sets, and only the person ends it

## Context

The workout screen does one set at a time, in the setup's order. A screen that shows the whole workout on one page is coming, where sets can be done and undone in any order, and exercises can be added. 0028 and 0031 find the current set by counting the saved ones, which only works in order. A set and the workout are still saved separately, so the page can close between the two.

## Decision

**Two kinds of workout**

- A workout in progress with an `exercises` list can be done in any order, and `OpenWorkout` reads and changes it. One without the list is done in order, by `ActiveWorkout`, as before. A workout keeps the kind it was started as
- The list has an object for each exercise and each set, so either can gain optional fields. What's added, removed, swapped, picked or entered is only there. The workout's copy of the setup still never changes
- A workout in any order ends only when the person finishes it. Doing every set doesn't end it

**What's done**

- Whether a set is done isn't stored. It's done if the device has a saved set with the same ID that isn't undone. A listed set has that ID from the start
- A set keeps its ID when it's undone. Doing it again is always sent as an edit (see 0017), even if it seems never to have been sent, because its first send may have just begun
- A saved set that the list lacks, or has under another exercise, is listed under the exercise it was done with. That happens if the page closed before the workout was saved
- Once a set is done, the saved set says what its type and values are. The list keeps only values that can't be saved yet, such as a blank weight

**Places**

- An exercise's `position` is its planned place, whenever its sets are done. It never changes during a workout. A removed exercise leaves a gap, and an added one goes after the highest place ever used in that workout
- A swapped-in exercise takes the same place and the sets that are left. Sets already done stay in an exercise of their own there. Undoing one leaves it as the exercise and equipment it was done with

**Workouts with no day**

- A workout started empty has the `setupDay` `Unplanned workout`, in `UNPLANNED_WORKOUT_DAY`. It never changes, because it's in people's history
- The next day is worked out as if unplanned workouts weren't there. They do count as training for rest days. If the setup has a day with that key, it's that day
- The download keeps the latest sessions without counting unplanned ones, as well as the latest of all

**What this changes**

- 0028: the current set, and a workout that ends after its last set, are only for a workout done in order
- 0031: so are `exercisesOf`, `swappedInExerciseIds`, `pickedEquipmentIds` and undoing only the last set. In any order, equipment is picked for one exercise in the list, not for every place that has it

## Alternatives rejected

- **One kind of workout for both screens**: workouts in progress would have to be converted, and the current screen would have to change
- **Storing whether a set is done**: it could disagree with the saved sets after the page closes between the two writes
- **A new ID each time a set is done again**: if the page closed before the workout was saved, the list would have the old ID, and the set would show twice
- **Numbering places by the order done**: the rules compare declines by place (see 0009), so the same workout in another order would get other targets
- **Leaving `setupDay` empty**: the API needs some text there, and older versions of the app would show a workout with no name
- **A `setupDay` such as `unplanned`**: History shows a key it can't find as it is, so this one has to read as a name

## Consequences

- Code that looks up `programme.days[setupDay]` has to cope with a day that isn't there
- Two exercises in the list can share a place after a swap. Place and exercise together are unique
- A set done again has more than one version in its edit log
- The download can have up to twice as many of the latest sessions
