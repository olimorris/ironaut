---
date: 2027-01-01
topics: ["layout"]
paths: ["src/lib/ui/**", "src/routes/+layout.svelte"]
amends: [6]
---

# A folding phone's panes and messages take room from the page, and never cover it

## Context

ADR 0006 had `TwoPanes.svelte` cover the whole page in `split`, fixed to the screen. The frame also puts messages above the page, about the connection and sets that are waiting or refused. The panes were drawn over them. A message at the foot of the screen could also cover the last button on a page.

## Decision

This replaces 0006's rule that the panes cover the page. The rest of 0006 stands.

- In `split`, the frame of a page with panes is exactly as tall as the screen. The panes fill what's left under anything above them, and each still scrolls by itself. Don't take the panes out of the page's flow
- Everything on a page with panes still goes in one of them
- Words the frame puts above the panes stay left of the fold
- While a message shows at the foot of a folding phone's screen, `--room-message` is set. Anything that scrolls the page or a pane adds it to its bottom padding, so the last control can be scrolled clear

## Alternatives rejected

- **Each page showing these messages inside a pane**: every new page with panes would have to remember to
- **Moving the panes down by a fixed amount**: the messages are more than one, and their height depends on their words
- **Making room for the message in every layout**: it would change the ordinary phone and desktop, where nothing was asked to change

## Consequences

- A new part that scrolls by itself has to add `--room-message`
- On an ordinary phone, a message can still cover the last button until it's dismissed
