---
date: 2026-12-31
topics: ["layout"]
paths: ["src/app.html", "src/app.css", "src/routes/+layout.svelte", "src/lib/ui/**", "static/manifest.webmanifest"]
amended_by: [T66, T107, T147, T152, T169]
---

# Every screen sits in one frame whose layout follows the space and the safe areas

## Context

Ironaut is used on phones, desktops and Apple's folding iPhone Duo, often as an app opened from the home screen. The Duo changes shape while someone is halfway through typing. Open on its side it's 951px wide, so width alone would give it the desktop layout. Closed or open on its side, iOS moves the clock and camera into an 84px strip down one side, which only the installed app gets to draw in. This adapts Macronaut's ADRs 0024, 0033, 0045 and 0059, and the iphone-duo skill's measurements from a real Duo.

## Decision

### Layouts

The layout follows the page's size and safe areas, never the phone's model or user agent. The skill's script, inline in `src/app.html`, sets `data-layout` on `<html>` before the first paint and again on each change.

| Layout | When | Navigation |
| --- | --- | --- |
| Phone | No `data-layout`, under 768px wide | Bottom bar |
| Desktop | No `data-layout`, 768px and wider | Sidebar |
| `column` | Duo closed, or either half of Split View | Icons in the side strip |
| `split` | Duo open on its side | Icons in the side strip, with room for two panes |
| `upright` | Duo open upright | Bottom bar |

- The script sets `column` or `split` for a page at least 500px tall with a right-hand safe area, by whether it's 768px wide. It sets `upright` for one 600 to 767px wide with none
- The left half of Split View has no safe area on either side, so it's found by elimination: the installed app, 441 to 599px wide, 500 to 720px tall, with a safe area at the bottom only. It gets `column` and `data-side="left"`, and the strip goes on the left
- While someone types in a page that already had a layout, the script stops trusting its height and bottom safe area, because an on-screen keyboard can change both. After a change of layout it scrolls the field back into view
- `manifest.webmanifest` says `display: standalone`, because a Safari tab never gets the strip. A tab gets the phone or desktop layout, or `upright`
- No `apple-mobile-web-app-status-bar-style` is set

### What a screen has to do

- **Add a link**: add it to `navLinks` in `src/lib/ui/navigation.ts`, with its icon in `Icon.svelte`. Every layout shows that one list in the same order: Today, History, Exercises, Setup, Settings. Only pages that exist are in it
- **Hide the navigation**: add the page's route ID to `pagesWithoutNavigation` in `navigation.ts`. That hides the bottom bar, strip and sidebar, and the page needs its own way back
- **Fill the page**: the layout provides `<main>`, its margins and the space between its children. A page adds none of its own
- **Use two panes**: `TwoPanes.svelte`, with `first` and `second`. In `split` they meet at the middle of the screen, scroll separately and cover the page, so everything on that page goes in one of them. Elsewhere they stack
- **Keep clear**: anything fixed uses `--room-top`, `--room-right`, `--room-bottom` and `--room-left`, which take in the safe areas, the strip and the bottom bar. A modal dialog covers the navigation, so at its foot it uses `--safe-bottom`. In `split`, keep it off the middle of the screen. Anything that scrolls by itself needs a `scroll-padding` as tall as what's fixed over it
- **Guard wide styles**: every `@media (min-width: 768px)` rule leaves out `split`, with `:global(:where(:root:not([data-layout='split'])))` before the selector (without `:global` in `app.css`). `navigation.test.ts` checks the rules written that way. The same goes for `matchMedia` and container queries, which it doesn't check
- **Never remount**: a change of layout is CSS only, on the same elements. Don't render different markup or routes per layout, and don't key anything on the layout

## Unconfirmed

- The skill's closed, open and upright sizes were measured with the `black-translucent` status bar style. Ironaut sets none, so those numbers are unconfirmed for it
- Whether the on-screen keyboard shortens an installed app's page on a Duo
- Split View with the phone held upright
- iOS can leave an empty band after a turn or an app switch ([WebKit bug 313800](https://bugs.webkit.org/show_bug.cgi?id=313800)). The skill's workaround isn't added until someone sees the band in Ironaut. The script already holds its layout while `data-layout-held` is set, which the workaround uses

## Alternatives rejected

- **Detecting the model or user agent**: each new phone would need adding, it can be faked, and it doesn't say whether the phone is folded
- **Media queries alone**: they can't read a safe area
- **`window.screenX` or the screen's size for the left half**: they're the same in both halves
- **Separate markup or routes per layout**: folding would rebuild the screen and lose what was typed
- **Different links in each layout, as Macronaut has**: all five fit in the strip, and someone folding the phone shouldn't have to find anything again

## Consequences

- A desktop window or tablet 600 to 767px wide gets `upright`
- Another installed app window of the left half's size and safe areas gets the strip on the left too
- With the keyboard up, the strip may be too short for every link, and then the links scroll
- A new desktop style without the guard shows up on an open Duo
