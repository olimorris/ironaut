---
date: 2026-12-31
topics: ["setup", "history"]
paths: ["src/lib/workout/*.ts", "src/routes/workout/**", "src/routes/+page.svelte"]
amended_by: [31, 34, 35, 36, T112]
---

# One module keeps workouts on the device, where sets are saved before they are sent

## Context

A set mustn't be lost when the connection drops, the server fails or the page reloads. The [v1 spec](../spec/ironaut-v1.md) also says that a broken setup can't stop a workout, and that a workout in progress keeps the revision it started with. Several people can sign in on one device, and later tasks will add opening the app offline and sending in the background.

## Decision

**One owner**

- `src/lib/workout/storage.ts` is the only code that touches the device's storage for workouts. It holds the last working setup and its revision, the workout in progress, and sessions and sets with whether the server has confirmed each one
- Everything is kept under the account's ID. A `WorkoutStorage` is made for one account and can't reach another's. Signing out leaves it all on the device
- It uses localStorage, with an entry per set. A write is finished before the next line runs, and two tabs can't overwrite each other's sets

**Saving, then sending**

- Done saves the set on the device before any request is made. If the device can't save it, the person is told and the set stays on the screen
- `send.ts` sends what isn't confirmed, each session before its sets. A set that fails or is refused stays, marked as not sent, and the workout carries on. For now only Done sends
- Before each send it asks `/workout/account` who is signed in, because the API stores a set for whoever that is, and it may have changed in another tab
- The next day and later targets count sets that are still waiting. A set on the device and in the server's history counts once, as the server has it
- The device's copy of a finished workout is removed once the server has confirmed all of it and has sent the session back

**The setup a workout uses**

- Starting a workout copies the setup and its revision into it. The workout uses only that copy, and its sets record that revision, whatever becomes active later
- Today validates the setup it receives, and keeps a working one only when page data arrives and only if it isn't older than the one kept. Saving in answer to a storage change would make two open tabs set each other off. If it's broken, new workouts use the last working one on the device, or else the built-in default as revision 1 (see 0014)
- The current set is worked out from the sets saved, and isn't stored, so the two can't disagree

## Alternatives rejected

- **IndexedDB**: every write finishes later, so a reload could lose what was just typed, and Done would have to wait before it could move on. It's the only one of the two that a service worker can read
- **Sending first and keeping only what fails**: a page that closes during a request would lose the set
- **One entry holding the whole workout and its sets**: two open tabs would overwrite each other's sets
- **Looking up the workout's revision on the server after a reload**: a failure there would stop the workout
- **Trusting the page to know who's signed in**: signing in as someone else in another tab changes the cookie under it

## Consequences

- Sending from a service worker needs the waiting sets moved to IndexedDB, inside `storage.ts`
- localStorage holds about 5 MB for the whole site. Only unsent workouts build up in it
- Someone else who signs in could still do so between the check and the send. Closing that gap needs the API to be told whose set it is
- A set that the server refuses is sent again on every Done
- Clearing the browser's data loses sets that haven't been sent
