---
date: 2027-01-02
topics: ["layout"]
paths: ["src/app.css", "docs/style-guide.md"]
amends: [5]
---

# The colours are Ironaut's own, from its style guide

## Context

ADR 0005 gave Ironaut Macronaut's colours. Ironaut is being redesigned, with a style guide of its own that uses steel blue instead of Macronaut's green and violet. The redesign arrives in steps, starting with colour.

## Decision

This replaces 0005's rule that the colours are Macronaut's. DM Sans is still Macronaut's, and 0005's other rules still apply.

- The colours are Ironaut's own, from `docs/style-guide.md`. `src/app.css` holds their values
- Token names that already existed stay, even where the guide uses another name. The guide lists both
- The number on the 10 kg plate, white on #2e8b57, needs a contrast of only 3:1, not 4.5:1. It is drawn at 24px or more, or at least 18.66px bold

## Alternatives rejected

- **Keeping Macronaut's colours**: they don't match the redesign
- **Renaming tokens to the guide's names**: every component that uses them would change in a step that is only about colour
- **A slightly darker green for the 10 kg plate**: it would reach 4.5:1, but the user's colour is kept

## Consequences

- Colour changes in Macronaut are no longer copied over
- Whatever draws the 10 kg plate's number has to draw it as large text
- The app follows the rest of the guide only as later steps land
