---
date: 2027-01-02
topics: ["layout", "offline"]
paths: ["src/lib/ui/**", "src/lib/offline/start-from-navigation.svelte.ts", "src/routes/+layout.svelte", "src/routes/setups/**"]
amends: [T107]
---

# The navigation is Today, History, Start, Exercises, Setup, and Start works from the device's copy

## Context

The redesign's style guide has five navigation targets, with a coral Start in the middle. Starting or continuing a workout is what people do most, and before this it took a visit to Today or Workouts. The navigation is on every page, also without a connection, where only what's on the device can be read. The setup and the settings are changed rarely.

## Decision

This replaces three of T107's rules: its order of the links, that Setup opens from the **Setup** link on Workouts and has a button back there, and that a waiting proposal marks Workouts and that link. Setup keeping its address, `/setups`, stands.

- Every layout shows Today, History, Start, Exercises, Setup, in that order, from `navLinks` in `src/lib/ui/navigation.ts`
- Start is an action. It opens the workout in progress, or starts the one Today suggests and opens it. It doesn't ask about rest days
- Start names and starts its workout from the device's copy alone, the same with or without a connection. It never calls `receiveTodayData`. With nothing downloaded it has no name and opens Today
- A page that asks before it's left is listed in `pagesThatAskBeforeLeaving`. On it, Start starts a workout only once the person has chosen to leave
- Workouts and Settings aren't in the navigation. They open from links under Setup's title, also without a connection, and each has a button back to Setup
- A waiting proposal marks Setup, and nothing else in the navigation
- In the bottom bar Start is a raised circle. Anything kept clear of the bar, with `--room-bottom`, keeps clear of the circle too

## Alternatives rejected

- **Start as a link to a page that starts the workout**: visiting an address would change data, and a reload or the back button could start another
- **Asking the server what's next**: Start would stop working without a connection, and could disagree with what the device then opens
- **Starting the workout before an unsaved page has answered**: someone who chose to stay would have a workout they didn't want
- **Always starting only once the navigation is under way**: without a connection the next page loads in full, which could lose a workout that isn't saved yet. Other pages save first, then go

## Consequences

- Workouts and Settings are one step further away, and so is the version number on phones
- No link is marked on Workouts, Settings or their subpages
- Start goes by what was last downloaded, so for a moment after a change made on another device it can name another workout than Today
- A new page that uses `askBeforeLeaving` and isn't listed would have the workout started before it asks
