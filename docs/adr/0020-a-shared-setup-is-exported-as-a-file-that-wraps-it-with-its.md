---
date: 2026-12-31
topics: ["setup", "api"]
paths: ["src/lib/setup/export.ts", "src/lib/server/setups/export.ts", "src/routes/api/v1/setups/active/**"]
---

# A shared setup is exported as a file that wraps it with its custom exercises, and holds nothing else about the person

## Context

A person can download their setup to share it, or to move it to another Ironaut server (see the [v1 spec](../spec/ironaut-v1.md)). A setup can use custom exercises, which exist only in one server's database (see 0012), and the `ironaut/1` format rejects unknown fields (see 0003). A shared file may end up anywhere.

## Decision

The file is `{ "format": "ironaut-export/1", "setup": ..., "exercises": [...] }`, and `setupExportSchema` in `src/lib/setup/export.ts` defines it.

- `setup` is the whole active setup, unchanged
- `exercises` holds each custom exercise the setup uses, once, with its ID, name, equipment type and muscles. Built-in exercises and unused custom ones are left out
- Nothing else about the person is ever exported: no workout history, current weights, equipment they own, weight increments, keys, or account details such as a username or user ID. Each field of the file is named in the code, so a new column isn't shared by accident
- Unknown fields are errors at the top level and in each exercise. Adding or changing a field means a new `format`
- Only the signed-in person's active setup can be exported, not earlier revisions or proposals

## Alternatives rejected

- **Custom exercises inside the setup**: the setup format would have to change, and every stored setup and agent would have to cope with definitions that only matter when sharing
- **The setup on its own**: another server wouldn't know what its custom exercise IDs mean, so the validator would refuse it
- **Every custom exercise the person has**: the others say something about the person, and the setup doesn't need them
- **Copying each exercise's whole record and removing what's private**: a field added later would be shared until someone remembered to remove it

## Consequences

- The text someone typed, such as the setup's name, its messages and exercise names, is shared as it is
- A custom exercise keeps its ID in the file, so whatever reads it has to deal with an ID that's already taken
- The schema checks structure only, so a reader also has to run `validateSetup` with the built-in IDs and the file's
- An older Ironaut can't read a file with a newer setup format, or an exercise with an equipment type or muscle it doesn't know
