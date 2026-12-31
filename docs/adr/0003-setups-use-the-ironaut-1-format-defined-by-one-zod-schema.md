---
date: 2026-12-31
topics: ["setup"]
paths: ["src/lib/setup/**"]
---

# Setups use the ironaut/1 format, defined by one Zod schema that rejects unknown fields

## Context

A setup is one JSON document that says what a person trains, how targets progress and what the workout screen shows. Agents write setups from a published description of the format. The browser and the server both read them, and the [v1 spec](../spec/ironaut-v1.md) plans a native iPhone app that will too. The v1 spec leaves some names and values open.

## Decision

- Every setup has `"schema": "ironaut/1"` and follows the format in `src/lib/setup/schema.ts`
- One Zod schema in that file is the source of the TypeScript types, the structural checks and the JSON Schema. None of them is written by hand
- Unknown fields are errors at every level
- `validateSetup(input, exerciseIds)` has the final say on whether a setup is valid. It also checks what JSON Schema can't: references between parts, rule order, placeholders and the required screen components
- Callers pass in the exercise IDs. The module doesn't load an exercise library
- The validator doesn't fill in defaults. The code that uses an omitted option decides what it means
- `src/lib/setup/` runs in the browser and on the server, so it imports nothing from `src/lib/server/` or Node

These names fill gaps in the v1 spec: `anySetBelow` and `sessionsAtWeight` as conditions, `{ "reduce": <percent> }` as a weight result, the component option names, and the named sizes, positions and colours.

## Alternatives rejected

- **Separate types, checks and JSON Schema**: they could drift apart, and agents would then learn a format the validator rejects
- **Ignoring or removing unknown fields**: an agent that misspells an optional field would get no error, and the setup would behave differently from what it intended
- **Importing the exercise library in the validator**: people can add custom exercises, so the known IDs differ between users. Passing them in treats built-in and custom exercises alike
- **Relying on the JSON Schema alone**: it can't check that a name in one part exists in another

## Consequences

- Zod is a runtime dependency, in the browser as well as on the server
- An older version of Ironaut rejects a setup that uses a field added later, so adding fields needs care even within `ironaut/1`
- A setup can pass the JSON Schema and still fail `validateSetup`
- Reference errors are only reported once the structure is right, so fixing a setup can take two passes
