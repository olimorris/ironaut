---
date: 2026-12-31
topics: ["offline", "history", "api"]
paths: ["src/lib/offline/**", "src/lib/workout/**", "src/routes/history/**", "src/routes/api/v1/sessions/**", "src/routes/api/v1/sets/**", "src/lib/server/history/replies.ts"]
amends: [16, 28, 31, 34, 35]
amended_by: [T131]
---

# Changes to sets wait on the device until the account that made them can send them

## Context

People log sets where there's no signal, and the answer to a send can be lost. The app can close at any moment, two tabs can be open, and someone else can sign in before a set is sent. The server keeps the first send of a set's ID (0016) and lets the latest edit win (0017). This adapts Macronaut's ADR 0023.

## Decision

**What waits**

- New sets, edits and removals, in the `ironaut-unsent` database from 0034, saved there before the first request, online too. Each entry has its account, its session and the whole set
- One entry for each set, holding its latest state. An entry is marked just before its first send. Until then a change is made in place, and a removal deletes it. After that the server may have the set, so a change goes as an edit or a removal, with the time the person made it
- Correcting a set in History works this way too. The page's own form is used only before its script has loaded
- The server has nowhere to record that a workout is finished, so only the device knows. A finished workout is sent as its session and sets
- The database's version never changes, and fields are only ever added

**Sending**

- `src/lib/offline/send.ts` sends, one request at a time and in one tab at a time: when the app opens or comes to the front, when the connection returns, after each change, and 30 seconds after a failure
- A session goes before its sets
- Only a 400 with a reason, in a reply with `x-ironaut-account`, is a refusal. After anything else, such as a 5xx, a timeout, a redirect or a proxy's page, the change goes on waiting
- What's refused stays, with the reason, and isn't sent again until the person asks. They can also discard it. If a session is refused, so are its sets. Nothing else is held up

**Whose they are**

- Each request names the account that logged the change, in `x-ironaut-logged-by`. If someone else is signed in, `/api/v1/sessions`, `/api/v1/sets` and `/api/v1/sets/edits` store nothing and answer 403, and the change waits for its owner. A request without the header works as before
- Signing out leaves what's waiting on the device, and doesn't ask

**What's shown**

- Every page says how many sets have something waiting. Refused ones are counted apart, and listed in History
- History adds what's on the device to what the server sent, or to the downloaded copy when offline. A sent change is used until the server's history was read after it was stored, going by the `Date` of the server's answer and the time that the page's data was read

**What this changes**

- 0016: the 403 above
- 0028: Done isn't the only thing that sends, and a refused set isn't sent on every Done. The server now checks the account, which closes the gap it describes between the check and the send. A waiting edit counts in place of the server's version
- 0031: undoing a set that was never sent deletes it, and no removal is sent
- 0034: edits wait too, and History opens offline
- 0035: the copy lists the last change to each set that was confirmed before it was asked for, not the sets' IDs. `SAVED_DATA_FORMAT` is 2, so a copy from before is ignored until the next refresh

## Alternatives rejected

- **Background Sync in the service worker**: Safari doesn't have it, so iPhones would need this path anyway
- **Queueing every request in order**: several edits to one set would all be sent, and one that's stuck would block the rest
- **Changing the set in place after a lost answer**: the server ignores a second send of the same ID, so the change would be lost
- **Checking the account only on the page**: another tab can change it between the check and the send
- **Treating any 4xx as a refusal**: proxies send those too, and a 401 or 403 is about who's signed in
- **Asking before signing out, as Macronaut does**: nothing is deleted, so there's nothing to ask
- **Comparing the device's clock with the page's data**: a phone's clock can be wrong

## Consequences

- Changes wait for as long as the app stays closed
- An edit from a device with a slow clock can lose to an earlier one, now for corrections in History too
- Versions of a set that were replaced before they were sent never reach its edit log
- The API has to go on accepting what older versions of the app saved
- New code that sends history from the device has to go through the queue and name the account
- Offline, History has only the downloaded workouts and those on the device
