---
date: 2027-01-01
topics: ["layout"]
paths: ["src/lib/ui/**", "src/routes/workouts/**", "src/routes/setups/**"]
amends: [6]
amended_by: [T139]
---

# Workouts takes Setup's place in the navigation, and Setup opens from it

## Context

People need a page that lists every workout in their setup, so that they can preview one and start it. ADR 0006 has five links in one order, and all five fit the Duo's side strip. A sixth would be harder to fit. The setup is changed rarely, and workouts are picked often.

## Decision

This replaces 0006's order of the links. The rest of 0006 stands.

- Every layout shows Today, Workouts, History, Exercises, Settings, in that order
- Setup keeps its address, `/setups`. It opens from the **Setup** link on the Workouts page, and has a button back to Workouts
- While a proposal waits for approval, the Workouts link in the navigation is marked, and so is the Setup link on the Workouts page. Both say it in words that a screen reader reads

## Alternatives rejected

- **A sixth link**: the bottom bar and side strip would be crowded
- **Putting Setup under Settings**: the setup is what the workouts come from, so it belongs beside them
- **Marking only the link on the Workouts page**: someone on another page wouldn't notice a proposal

## Consequences

- Setup is one step further away
- No link is marked as current while Setup is open
