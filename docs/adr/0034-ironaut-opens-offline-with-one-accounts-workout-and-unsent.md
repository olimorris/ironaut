---
date: 2026-12-31
topics: ["sign-in", "offline"]
paths: ["src/service-worker/**", "src/lib/offline/**", "src/lib/workout/storage.ts", "src/routes/offline/**", "src/hooks.server.ts", "vite.config.ts"]
amends: [10, 28]
amended_by: [35, 36, T131, T160]
---

# Ironaut opens offline with one account's workout, and unsent sets outlive signing out

## Context

Gyms often have no signal, and a home server is sometimes down. A workout that's under way has to carry on, even if the phone closes the app in between. What someone lifts is private, a device can be shared, and every route needs sign-in (see 0010). Sets that haven't reached the server exist nowhere else. This adapts Macronaut's ADR 0020.

## Decision

**What the service worker caches**

- The built files, everything in `static/` and one empty page, `/offline`, in a cache for each version. They're the same for everyone. It never stores a reply to a page or an API request, so a new route is safe without doing anything
- Pages come from the network first. With no connection, no answer in 10 seconds, or a gateway error from a proxy, it opens the empty page. That starts the app, which shows Today, the workout in progress, or what needs a connection. An error of Ironaut's own is shown as it is

**New versions**

- A new service worker waits until no page is using the old one, then deletes the old files. There's no `skipWaiting`
- `/service-worker.js` is served with `no-cache`, which `vite.config.ts` adds to the adapter's file list. The build fails if it can't
- An IndexedDB database's version never goes up, because an old page couldn't open it any more. Data for drawing a workout has a format number instead, and another number means it's ignored

**Whose data it is**

- Private data is in the `ironaut-private` database: the last working setup, the workout in progress, what the workout page last got from the server, and confirmed sets. What the page got is kept only while that workout is in progress
- It has one owner. Every reply through `src/hooks.server.ts` names its account, or `none`, in `x-ironaut-account`, except the redirect to `/sign-in`, which counts as `none`. The service worker reads it before the page gets the reply. Anyone but the owner removes the data
- Each change of owner is counted. A write that started before a change is refused, in the same transaction that would have saved it
- The data is only hidden when a reply can't be trusted to say who's signed in: a redirect whose target the browser hides, a plain form, a sign-in form, or a reply older than the last change. The service worker then asks `/health`, and that reply shows it again or removes it

**Unsent sets**

- They're in a database of their own, `ironaut-unsent`. Each has its account and its session, so it can be sent once everything else is gone
- A set that was undone waits there too, with its removal, until the server confirms that. Then it moves to the private data, and goes with its session
- Signing out never deletes them and doesn't offer to. Other accounts don't see them, and they're sent only while their own account is signed in. They aren't encrypted

**Changes to 0010**

- The public list gains `/offline`, the only prerendered page. It's built with nobody signed in

**Changes to 0028**

- Workouts are in IndexedDB, not localStorage, and signing out removes all but the unsent sets
- `storage.ts` keeps a copy in memory, read before the app starts (`src/lib/offline/hooks.client.ts`), so pages still read and write without waiting. A set still goes to localStorage before anything is sent, and Done still says so if it can't. It's moved to IndexedDB straight away, or the next time the app opens

## Alternatives rejected

- **Caching pages as they're visited**: each new page would need a decision about whether it's safe to keep
- **Leaving workouts in localStorage**: a service worker can't read it, so signing out couldn't clear it unless a page ran afterwards
- **Only IndexedDB, with no localStorage step**: its writes finish later, so a page that closes just after Done could lose the set, and a full device would be noticed too late to keep it on the screen
- **Deleting at any hidden redirect, as Macronaut does**: its days can be fetched again. A workout in progress can't
- **Clearing the data from the Sign out button**: it misses sessions the server ended, and someone else signing in
- **Asking before signing out with unsent sets**: the choice would be to lose them or stay signed in, and neither is needed
- **Only the history of the workout's own exercises**: the rest is needed as soon as an exercise is swapped
- **Swapping to a new service worker straight away**: it would delete files that open pages still need

## Consequences

- Changing `WorkoutData` means raising `WORKOUT_DATA_FORMAT` in `src/lib/offline/format.ts`
- A workout can be opened offline only once its page has loaded with a connection
- Ann's workout in progress is lost if she signs out part-way. Its sets aren't
- A device that's offline can't know that its session has ended. Its data stays until it next reaches the server
- Someone with access to the browser's storage can read another person's unsent sets
- Links to built files are absolute, because the empty page opens at any address
- The tests build the app and run it in Google Chrome, so they need it installed
