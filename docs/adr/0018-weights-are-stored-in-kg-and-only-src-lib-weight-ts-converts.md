---
date: 2026-12-31
topics: ["database", "weights"]
paths: ["src/lib/weight.ts", "src/lib/server/weight/**", "src/lib/voice/**", "src/lib/workout/components/target-text.ts", "src/routes/settings/+page.server.ts"]
---

# Weights are stored in kg and only src/lib/weight.ts converts or displays them

## Context

People lift with plates marked in kg or lb, and may change which one they use. The rule engine, voice messages and API all need one meaning for a stored weight. Conversion had already been written in two places before any screen saved a weight. This adapts Macronaut's ADR 0025.

## Decision

- Stored weights, and weights in the API, are always in kg and never rounded
- `src/lib/weight.ts` is the only code that converts a weight or formats it as text. It runs in the browser and on the server, so it imports nothing from `src/lib/server/`
- 1 lb is 0.45359237 kg. Weights show at most two decimals, with no trailing zeros and no thousands separator
- The unit is kg or lb, in `users.weight_unit`. It starts as kg. It changes only what a person sees and types, so changing it never touches a stored weight
- `src/lib/server/weight/unit.ts` reads and saves a person's unit
- A field shows a rounded number. A form that saves a weight leaves the stored one alone when its field wasn't changed, or each save would shift it
- The workout components still get weights that are already in the person's unit (see 0011). They format them with `formatConverted`, which doesn't convert

## Alternatives rejected

- **Storing each weight in the unit it was typed in**: every comparison and sum would have to convert first, and one that forgot would be wrong without an error
- **Rounding the kg before storing it**: a weight typed in lb could come back as a different number
- **One decimal, as Macronaut has**: gym plates come in 1.25 kg
- **Stone**: gym weights aren't marked in it
- **Keeping the unit on the device, like the Appearance choice**: someone's phone and laptop would show the same workout in different units
- **Putting the module in `src/lib/server/`**: SvelteKit doesn't let browser code import from there

## Consequences

- A screen that shows or takes a weight needs the person's unit from the server
- A weight typed in lb is stored as a long decimal, such as 20.41165665 kg
- The database doesn't check the unit, because adding a check would rebuild the `users` table. The form action refuses anything else
