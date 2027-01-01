---
date: 2027-01-01
topics: ["setup", "history", "offline"]
paths: ["src/lib/workout/**", "src/routes/workouts/offer/**"]
amends: [31, T112, T127]
---

# A finished workout is offered back to the setup, and changes nothing there without a yes

## Context

A workout on the one-page screen can be started empty, and its exercises and sets can be added, removed, swapped and moved (see T112 and T114). People want to keep what they did. Their setup may have changed since the workout started, there may be no connection, and a reply can be lost after the server has saved. Only the person's own edit can change the setup (see T106).

## Decision

**What's offered**

- Finishing a workout on the one-page screen with a ticked working set can offer to save it: an empty one as a new workout, and one from the setup as an update of that workout. Nothing changes until the person presses the button

**What counts as a change**

- Only working sets count, including those to failure. Warm-ups, weights, reps, equipment and set type alone never do
- Leaving something unticked isn't a removal. Only removing it is
- An added exercise, a swapped-in one or an extra set counts only with a ticked working set. The new number of sets is the number listed if that's below the setup's, or else the larger of the setup's number and the number ticked. One that comes to no sets is removed
- A swap part way through an exercise is a swap, and the sets of both count together. The exercise ticked last in that place is the one saved, so swapping back and finishing on the original isn't a swap
- A swap keeps the entry's rep range, rules, warm-up, rest and superset, but not its note. An added exercise takes `findProgrammed`'s entry without a superset label. The others keep their entries, except that a superset left in pieces is tidied, and the offer says so

**Order**

- The order on screen is the order of `WorkoutInProgress.exercises`, which the person can change. It's separate from `position`, which never changes. The list is never sorted by `position`. A position from the setup is the exercise's index in the day plus 1
- During a workout, a superset is neighbours in the order on screen with the same label. So moving an exercise can change which one the rest follows, or take it out of the superset

**When an update is out of date**

- The update is refused if that workout in the current setup differs from the one the session started with. Other edits to the setup don't matter. A new workout overwrites nothing, so it's always added to the current setup
- The change is made to the current setup and sent with its revision, so a save in between is refused

**Where offers are kept**

- An offer is private data on the device, written only by `storage.ts`, in the same write that ends the workout. It stays until it's saved or turned down, the person signs out, or they delete their workouts. An offer whose workout started before that goes with the workout (see T131)
- Before a save is sent, the offer records the revision and workout being sent. If the revision after it has that workout, the save was stored, and isn't sent again
- The page for an offer has no `load`. It asks the server with actions, so it opens without a connection and is never reloaded over what's typed

## Alternatives rejected

- **Judging out of date by the revision**: saving one finished workout would lose the chance to save another that's waiting
- **Choosing which changes to save**: more to build and to read. The workout can be edited afterwards
- **Numbering places again when an exercise moves**: the rules compare declines by place (see 0009), so targets would change
- **Keeping offers on the server**: they couldn't be made without a connection, and would need a new table and API
- **A save that the server recognises as a repeat**: it needs server changes, and the revision after already shows what was stored
- **Renaming the session in History**: a session never changes after it's first sent (see 0016)

## Consequences

- A workout saved as new is still `Unplanned workout` in History
- Signing out loses offers that haven't been answered
- The screen that shows one set at a time makes no offer

**What this changes**

- 0031: a swap on the one-page screen can be saved to the setup. On the other screen it's still for one workout
- T112: the workout's copy of the setup still never changes, but what was added, removed, swapped and moved can now be saved to the setup. A list that's sorted by place is no longer assumed
- T127: a superset was neighbouring places in the workout. It now goes by the order on screen, and T127's other rules stand
