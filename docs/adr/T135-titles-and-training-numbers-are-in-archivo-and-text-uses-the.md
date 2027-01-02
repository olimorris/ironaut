---
date: 2027-01-02
topics: ["layout"]
paths: ["src/app.css", "src/routes/+layout.svelte", "src/lib/ui/**"]
amends: [5]
---

# Titles and training numbers are in Archivo, and text uses the shared type roles

## Context

Ironaut's style guide draws titles, weights and reps in Archivo, a wide, heavy face, and everything else in DM Sans, which ADR 0005 took from Macronaut. Screens are moving to the guide one at a time, and each would otherwise write out sizes, weights and widths of its own.

## Decision

This adds to 0005, whose other rules still apply, including that fonts ship with the app.

- Archivo is used for titles and training numbers, and DM Sans for everything else
- Both come from Fontsource packages and are built into the app, so they work offline and no page asks another host for a font. Archivo is imported as `@fontsource-variable/archivo/wdth.css`, the file that has the width axis
- Text uses the shared type roles in `src/app.css`, which are classes named `type-` and then the role. A component puts the class on the element and doesn't set its font properties again
- The roles set each font property by itself. A `font` shorthand can't take a width as a percentage, and it turns tabular figures off

## Alternatives rejected

- **A `font` token for each role**: it can't hold the width, so each use would need more tokens beside it
- **A set of custom properties for each role**: every component would repeat the same four or five declarations, and the desktop sizes
- **Archivo's default file**: it has no width range
- **Fonts from Google Fonts**: every page load would call another host, and the app couldn't be sure of having them offline

## Consequences

- A screen changes a role's look in one place
- The service worker stores about 250 KB more, because it caches Archivo's files for every alphabet
- The existing `--text-*` tokens stay for screens that haven't moved to the roles
- The DM Sans files have no tabular figures, so figures only line up in Archivo
