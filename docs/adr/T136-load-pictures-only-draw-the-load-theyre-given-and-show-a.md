---
date: 2027-01-02
topics: ["layout"]
paths: ["src/lib/workout/load-picture/**"]
---

# Load pictures only draw the load they're given, and show a message when it can't be made

## Context

A load picture shows what to put on the bar, and other screens will use it. Not every weight can be made from a person's plates. Someone mid-set may load what the picture shows without adding it up.

## Decision

- A load picture draws only the load the caller passes in. The caller works out the plates with `platesPerSide`
- Nothing in `src/lib/workout/load-picture/` works out plates, fetches, saves, reads device storage or imports from `src/lib/server/`, as for the workout components (see 0011)
- When the load can't be made, the picture is replaced by a message naming the weight. It never shows the nearest load that can be made
- The picture is hidden from screen readers. Its caption or message is ordinary text
- Weights and plate numbers are formatted by `src/lib/weight.ts` (see 0018)

## Alternatives rejected

- **Working out the plates inside the picture**: it would need the person's plates and bar weight, which the caller already holds, and a preview couldn't draw a load without them
- **Drawing the nearest load that can be made**: someone could lift the wrong weight without noticing
- **Drawing an empty bar when the load can't be made**: it reads as "lift the bar alone"

## Consequences

- Every screen that shows a picture calls `platesPerSide` first
