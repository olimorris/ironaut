---
date: 2027-01-01
topics: ["database", "offline", "api"]
paths: ["src/lib/equipment/**", "src/lib/server/equipment/**", "src/routes/settings/equipment/**", "src/lib/offline/refresh.ts"]
amends: [13, 35]
---

# Each barbell has its own bar weight, plates belong to the person, and null means the default

## Context

The app will show which plates to put on the bar for a weight. That needs what the bar weighs and which plates there are. Until now a barbell held only the weights it can be set to (see 0013). Most gyms have a 20 kg bar and the same plates, so most people shouldn't have to enter anything.

## Decision

**What's stored**

- Bar weight belongs to a barbell, in `equipment.bar_kg`. No other type can have one
- Plates belong to the person and are shared by all their barbells, in `users.plates_kg`. It's a list of sizes, not how many of each, so a combination can use any number of a size
- Both are in unrounded kg (see 0018)
- Null means the person hasn't entered it, and is read as the default. The defaults are constants in `src/lib/equipment/defaults.ts`, and are never written to the database. Saving a form without changing a number leaves null as it is
- `src/lib/server/equipment/` is the only code that reads and writes either column, and it fills in the defaults. Everything else gets `barKg` and `platesKg` with a value

**What this changes**

- 0013: a barbell holds a bar weight as well as its name, type and weights. Its lowest weight stays separate, and the bar weight and plates have no effect on available weights, steps or targets. 0013's rule that a setup never holds equipment covers both
- 0035: the device's copy also has the plates, and a bar weight on each barbell. `SAVED_DATA_FORMAT` is 3, and a download without plates is incomplete

Clearing all training data (see T131) puts both back to null.

## Alternatives rejected

- **Writing the defaults to each account**: changing a default later couldn't tell someone who entered 20 kg from someone who never looked
- **Plates on each barbell**: barbells in one gym share a rack of plates, so people would enter the same list for each
- **One bar weight for the person**: a curl bar and a standard bar weigh different amounts
- **Using the barbell's lowest weight as the bar weight**: someone can set the lowest weight above the bar, and changing what it means would change existing targets
- **Different defaults for people who use lb**: the unit is only how weights are shown (see 0018), so changing it would change what the bar weighs

## Consequences

- People who use lb see the defaults converted, such as 44.09 lb for the bar, until they enter their own
- Someone with two gyms has one list of plates for both
- A combination can need more plates of a size than the person has
- The API can't tell a client whether a value is the default or was entered
