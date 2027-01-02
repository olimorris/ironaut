---
date: 2027-01-02
topics: ["layout"]
paths: ["src/lib/workout/Today.svelte"]
amends: [6]
---

# Today's two columns on an open folding phone are a grid that meets at the fold and scrolls as one page

## Context

Today has a main column and a second one with last week and recent workouts. On a folding phone open on its side there's room for both, and neither may lie across the fold. ADR 0006 has screens with two panes use `TwoPanes.svelte`, where each pane scrolls by itself. On a wide desktop, Today's blue area runs across both columns, and folding or resizing must not remount anything.

## Decision

This replaces 0006's rule that two panes are made with `TwoPanes.svelte`, for Today only.

- In `split`, `Today.svelte` is a CSS grid with two columns that meet at the middle of the screen, and the page scrolls as a whole
- The blue area, the main column and the second column are three sibling elements. Each layout places them with CSS
- Anything else on the page, such as Sign out or a message, stays left of the fold

## Alternatives rejected

- **`TwoPanes`**: the blue area would be inside one pane, and on the web it has to run across both columns from the same element
- **Separate markup for `split`**: folding would remount the page and could lose the chosen workout

## Consequences

- The two columns don't scroll separately. Scrolling down the targets scrolls last week away too
- A new part of Today has to be given a column in the grid
- A change to where `TwoPanes` puts the fold doesn't reach Today
