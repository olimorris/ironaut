---
date: 2026-12-31
topics: ["layout"]
paths: ["src/app.css", "src/app.html", "src/lib/ui/**", "src/routes/+layout.svelte"]
amended_by: [T133, T135]
---

# Screens are built from the shared tokens and components in src/lib/ui/

## Context

Ironaut is meant to look like the sibling of Macronaut, whose screens repeat the same colours, type and parts, in light and dark, on phone and desktop. Ironaut is self-hosted, so a page shouldn't depend on anyone else's server. This adapts Macronaut's ADR 0003.

## Decision

- Colours, type, spacing and corner shapes are tokens in `src/app.css`. Each colour that differs between themes is defined once, as `light-dark(light, dark)`. Components use the tokens, not their own values for colour
- Screens are built from the shared components in `src/lib/ui/`. A part that only one feature uses stays with that feature
- Every text and background pair that's put together has a contrast of at least 4.5:1 in both themes, and `tokens.test.ts` lists the pairs. Anything that can be tapped is at least `--tap` (44px) each way
- The Appearance choice (Light, Dark or Match device) is stored on the device, and applied before the first paint
- Fonts ship with the app, so loading a page makes no request to another host
- The colours and DM Sans are Macronaut's. Its name, logo and food colours aren't used; `Wordmark.svelte` is the mark

## Alternatives rejected

- **A package of parts shared with Macronaut**: the two apps would have to change and release together. The parts are copied and adapted instead
- **Colours and parts written into each screen**: the themes and screens would drift apart
- **Fonts from Google Fonts**: every page load would call another host
- **Storing the theme on the server**: the choice is about one device

## Consequences

- A new colour is added as a token with both its light and dark values, and its pairs are added to the contrast test
- A fix to a part in Macronaut has to be copied over by hand
- The theme follows a choice only on the device where it was made
- The server can't know the choice, so the Appearance switch shows its selection once the page has loaded
