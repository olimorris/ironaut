---
date: 2027-01-02
topics: ["layout"]
paths: ["src/routes/+layout.svelte", "src/app.css", "src/lib/workout/one-page/**"]
amends: [6]
amended_by: [T152]
---

# A workout on the one-page screen replaces the navigation, which the frame tells by the workout bar being on the page

## Context

During a workout on the one-page screen, rest and Finish belong where the thumb is, which is where the navigation was. Both workout screens are at `/workout`, and so are "No workout in progress" and "Workout finished", which keep the navigation. So the route can't tell. The workout can also be opened offline, on a page that shows in place of the one that couldn't load, and it finishes or starts without any navigation between pages. Connection.svelte uses `hasNavigation` to decide whether to send waiting sets.

## Decision

This changes 0006's rule that navigation is hidden by route. The rest of 0006 stands.

- While an element with the class `workout-bar` is on the page, the frame hides the bottom bar, side strip and sidebar with CSS (`:has`). Nothing in a script has to be told, so it's the same online and offline
- The navigation's elements stay on the page, and `hasNavigation` still says yes. Don't add `/workout` to `pagesWithoutNavigation`, because sets would stop being sent there
- The bar takes the navigation's place in every layout: fixed along the bottom, fixed in the side strip, or on a desktop at the right of the screen's top bar. It's one element that CSS moves, inside the top bar
- `--room-bottom` takes the bar's height, `--height-workout-bar`, as it does the bottom bar's. The side strip's room is unchanged
- Stacked, the screen's first pane has `display: contents`, so that the top bar in it stays in view over the second pane too
- A screen that takes the navigation's place needs its own way back. Here it's the top bar's first button

## Alternatives rejected

- **Adding `/workout` to `pagesWithoutNavigation`**: it would hide the navigation on the one-set screen too, and stop sets being sent from the page
- **The screen telling the layout, through a context or shared state**: it has to be cleared on every way out of the screen, and says nothing that the page doesn't already show
- **A second address for the one-page screen**: a workout's screen is chosen by the workout in progress (see T114), and Start and offline pages would have to know it
- **Drawing the bar in the layout**: the layout would need the workout's state, which the screen holds
- **A separate bar for each layout**: folding would remount it and lose the focus

## Consequences

- Any other screen that puts `workout-bar` on the page hides the navigation
- Anything that styles the navigation has to keep the frame's rule winning over it
- On a folding phone open on its side, the top bar is in the first pane and the sets in the second
