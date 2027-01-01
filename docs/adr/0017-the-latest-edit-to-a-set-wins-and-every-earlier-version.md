---
date: 2026-12-31
topics: ["history", "database", "api"]
paths: ["src/lib/server/history/**", "src/routes/api/v1/sets/**"]
amends: [16]
amended_by: [T131]
---

# The latest edit to a set wins, and every earlier version stays in its edit log

## Context

A person can correct or remove a logged set from any of their devices, some of them offline. Edits can arrive late, more than once, in any order, or before the set itself, and a device's clock can be wrong. The [v1 spec](../spec/ironaut-v1.md) says that the latest edit wins and the earlier one is kept in an edit log.

## Decision

**What an edit is**

- An edit holds the whole set as it should be, whether the set is removed, the time it was made on the device, and an ID that the device makes. Removing a set and putting it back are edits like any other
- An edit's ID is a lowercase UUID, unique within its person's set. Sending the same ID again changes nothing, even if the contents differ
- Edits go to `POST /api/v1/sets/edits`. The reply is the set as it is now, so a device whose edit lost learns which version won

**Which version wins**

- The edit with the latest time wins, whichever arrives first
- An edit time later than the server's clock counts as the time the edit first arrived
- If two edits count from the same time, the one with the later device time wins, then the one with the higher ID
- The first send of a set loses to every edit, whatever their times

**The edit log**

- `workout_set_versions` holds every version of an edited set, including the first send and the one in use. Its rows never change. `workout_sets` holds a copy of the version in use
- A removed set keeps its row in `workout_sets`, marked as removed. `readHistory` leaves it out, and so targets do too
- `GET /api/v1/sets/edits?set=<ID>` reads the log, with the version in use first
- The log belongs to the person and is deleted with their account

**What this changes in 0016**

- An edit can arrive before its set, and creates it. The first send then goes in the log, not in history. It still answers 200 with the stored set
- When a set has been removed, the reply to sending it again also has `isRemoved: true`
- The 409 for a missing session also applies to edits
- History has one more link, from a version to its set

## Alternatives rejected

- **The last edit to arrive wins**: an old edit from a device that had been offline would undo a newer one
- **Merging edits field by field**: two half-applied corrections could make a set that nobody did
- **Recognising a repeat by its time and contents**: an edit with a time in the future would need its original arrival time looked up some other way, and two identical edits couldn't be told apart
- **Refusing an edit with a time in the future**: someone with a fast clock couldn't correct anything
- **Trusting a time in the future**: that edit would beat all others until its time came
- **Refusing an edit until its set is stored**: devices would need a second kind of retry, and the edit already holds everything needed
- **`DELETE` for removing a set**: it has no body to carry the edit's ID, its time and the set's values
- **Deleting the row of a removed set**: a late first send would bring it back

## Consequences

- A slow clock isn't corrected, so an edit from that device can lose to one made before it
- If a device with a fast clock sends several edits to one set, it has to send them in the order they were made, because they count from when they arrived
- Removing a set needs its values, so a device has to have the set to remove it
- The log grows with every edit, and nothing trims it
- Any new query on `workout_sets` has to leave out removed sets
