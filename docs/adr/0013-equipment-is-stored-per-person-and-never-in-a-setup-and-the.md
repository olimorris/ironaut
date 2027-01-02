---
date: 2026-12-31
topics: ["database", "setup", "sign-in", "api"]
paths: ["src/lib/equipment/**", "src/lib/server/equipment/**", "src/routes/api/**"]
amended_by: [T131, T134]
---

# Equipment is stored per person and never in a setup, and the /api/v1 routes share one set of rules

## Context

"Increase" in a progression rule means the next weight available on the person's equipment (see 0009 and the [v1 spec](../spec/ironaut-v1.md)). Which weights someone can load depends on their gym, and setups are meant to be shared. The spec also asks for a documented, versioned API that a later iPhone app will use, on a server that may be older or newer than the app.

## Decision

**Equipment**

- Equipment lives in the database, in rows that belong to one person. A setup never holds it: no piece, no weights and no ID, so a setup is safe to share
- A piece has a name, a type from the exercise library, and weights in kg: either `lowestKg`, `highestKg` and `stepKg`, or `listKg`. A weight is the number a person logs: the total with the bar for a barbell, one dumbbell, the marked weight on a machine, the added weight for bodyweight
- A piece keeps the type it was added with
- `src/lib/equipment/` turns a piece into its list of weights and finds the next one up or down, in the browser and on the server
- Removing a piece only hides it, whether or not history uses it, so history can always name it. Its row is deleted with its owner's account
- Each person is given a piece for every type they have never had. This happens when their equipment is read, not when the account is made, so it also covers older accounts and new types

**Routes under `/api/v1/`**

- They need sign-in, with the same session cookie as the app (see 0010). Signed out, they answer 401. A route also checks who's signed in itself
- A route only reads and changes the signed-in person's data. Another person's item gets the same 404 as one that doesn't exist
- Bodies and replies are JSON, and weights are in kg whatever unit the person views. A body without `Content-Type: application/json` gets a 415
- An error is `{ "message": "..." }`, with a plain message that can be shown to the person. Bad input gets a 400 that also has `field`, the path of what's wrong, such as `weights.stepKg`, or `body` when the body as a whole is unusable. Unknown fields are refused
- A route returns its errors with `json()` and never throws SvelteKit's `error()`, which sends HTML unless the client asks for JSON. SvelteKit's own replies, to an unknown path, an unsupported method or a crash, can still be HTML or plain text, so clients go by the status first
- Creating answers 201 with the new item, and removing answers 204

**Versions**

- Within v1, changes only add: a new route, a new optional field in a request, a new field in a reply, or a new value in a list such as equipment types. Clients ignore reply fields they don't know and cope with values they don't know
- A change that would break a client needs a new version, `/api/v2/`: removing or renaming something, changing what it means, or refusing input that was accepted. The v1 routes keep working alongside it until a later decision retires them

## Alternatives rejected

- **Equipment in the setup file**: sharing a setup would share someone's gym, the next person would have to edit it, and every change of weights would need a proposal and approval
- **Creating starting equipment with the account**: accounts that already exist would need a migration that writes it, and so would each new type
- **Deleting a piece that history doesn't use**: the server would have to ask history before every removal, and a device that's offline may still send sets for that piece
- **Storing every range as a list**: the screen couldn't show the lowest, highest and step that the person typed
- **The version in a header**: a path is easier to see in logs and to try by hand

## Consequences

- Hidden pieces stay in the database until the account is deleted
- History has to look up names with `equipmentNames`, which includes hidden pieces
- Someone who removes the only piece of a type has none until they add one, so code that picks equipment for an exercise has to cope with that
- A highest weight that isn't a whole number of steps above the lowest is never offered
