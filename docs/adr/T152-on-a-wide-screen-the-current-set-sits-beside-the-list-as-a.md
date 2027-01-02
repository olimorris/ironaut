---
date: 2027-01-02
topics: ["layout"]
paths: ["src/lib/workout/one-page/**", "src/lib/workout/one-page.svelte.ts"]
amends: [6, T147]
---

# On a wide screen the current set sits beside the list, as a second view of the same set

## Context

The one-page screen lists every set, in controls too small to read from a bench. A wide screen has room for the set to do next as well, with its load drawn large. On the Duo open on its side, the fold splits the screen in two.

## Decision

**One set, two views**

- The pane beside the list and the set's row are two views of the module's one current set (`OnePageWorkout.currentSet`, the row marked current). The pane keeps no value of its own, and changes the set through the same actions as the row
- It always shows that set. Tapping or typing in another row doesn't move it
- Its numbers change with the steppers only. A row is where to type

**Where it shows**

| Layout | Current set |
| --- | --- |
| Web, 1000px and wider | Left half, with the list and its header in the right half |
| Web, 768 to 999px | Above the list and its header, with rest and Finish along the bottom |
| `split` | The left pane, ending at the fold |
| Phone, `column`, `upright` | Not shown |

- The pane and the list are the same elements in every layout, as `TwoPanes.svelte`'s two parts. CSS hides the pane with `display: none`, which also takes it from keyboards and screen readers
- Side by side on the web, the frame is as tall as the screen and each half scrolls by itself, as in `split`, so a message above them can't push Done off the screen

**Rest and Finish**

- During a one-page workout, the side strip holds the rest timer and Finish in place of the navigation, as T147 has it
- On the web they're in the list's header from 1000px, and along the bottom below that. This changes T147, which put them in the header from 768px

This changes 0006's rule that only `split` has panes that scroll by themselves.

## Alternatives rejected

- **Values of the pane's own, saved on Done**: the row and the pane could disagree, and a fold could lose one of them
- **Moving the pane to the row last touched**: which set is next is already decided (T127, T140), and Done would stop meaning the next set
- **The pane on phones and the closed or upright Duo**: the list already does all it does, and there's no room for both
- **Different markup for each width**: folding would remount it and lose what was typed
- **A pane that sticks while the whole page scrolls**: a message above the page would push its foot off the screen

## Consequences

- Anything the pane shows or does goes in the module first
- On the web from 1000px, the window doesn't scroll during a one-page workout. Its two halves do
- The stepper from the weight and reps panel takes typed numbers, so the pane makes its fields read-only after drawing them
