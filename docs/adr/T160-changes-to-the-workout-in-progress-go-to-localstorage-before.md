---
date: 2027-01-02
topics: ["offline"]
paths: ["src/lib/workout/storage.ts"]
amends: [34]
---

# Changes to the workout in progress go to localStorage before IndexedDB

## Context

0034 keeps the workout in progress in IndexedDB, whose writes finish later. `saveWorkout` changed memory and queued the write, so a page that reloaded or closed first lost the last change, such as a typed weight or a moved exercise. That can happen to anyone who reloads, or whose phone closes the app, just after a change. Saved sets were safe, because they go to localStorage first. The service worker removes private data when someone signs out, and can't reach localStorage.

## Decision

- `saveWorkout` writes the whole workout to localStorage before it queues the IndexedDB write. There's one copy for each account, and a newer change replaces it
- The copy is removed once its own write is saved or refused. Each has an ID, so an older write that finishes leaves a newer copy alone
- When the app opens, a copy that's left is put back and saved, but only if the device still belongs to that account and the same workout is still in progress. Otherwise it's deleted
- Putting it back checks again in the transaction that saves it, because another tab may have saved a newer change or ended the workout
- If localStorage is full or blocked, the change goes only to IndexedDB, as before. Nothing is said, because it's usually saved a moment later
- This replaces one rule of 0034: private data is no longer only in `ironaut-private`. A change to the workout in progress can also be in localStorage, until it's saved or the app next opens

## Alternatives rejected

- **Waiting for the save before the screen changes**: someone can still close the app in the gap, and typing would wait for storage
- **Saving when the page is hidden or closed**: a page that's closing doesn't wait for IndexedDB, and a phone can end an app without telling it
- **Moving the workout in progress back to localStorage**: signing out couldn't remove it unless a page ran afterwards, which is why 0034 moved it
- **One copy for each tab**: the last change already wins between tabs, so more copies would only raise the question of which to put back
- **Only making the tests wait**: the app loses a real person's change in the same way

## Consequences

- If the app closes before a change is saved, the copy stays on the device until the app next opens, even if its owner has signed out since. `docs/privacy.md` says so
- Starting and finishing a workout aren't covered. A page still has to wait for `savedOrWaitingForServer` before it opens a new workout
- A browser or phone that crashes before localStorage is on disk can still lose the change
- Each change writes the whole workout twice, and while it's being saved it takes some of localStorage's space
- Anything else kept in IndexedDB that can't be lost when a page closes needs a step like this
