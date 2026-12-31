---
date: 2026-12-31
topics: ["exercises"]
paths: ["src/lib/exercises/**"]
amended_by: [12]
---

# Built-in exercise IDs never change and are never removed or reused

## Context

Setups and workout history refer to exercises by ID, such as `dumbbell-bench-press`. Both are kept when Ironaut updates, and setups can be exported to another server, which may run a different version. A changed or removed ID would leave them pointing at nothing, and a reused one would attach old history to a different movement.

## Decision

- A built-in exercise's ID never changes and the exercise is never removed from `src/lib/exercises/library.ts`
- An ID is never reused for another movement
- Names and muscles can be corrected, as long as the exercise is still the same movement
- IDs are lowercase words or numbers joined by hyphens, and unique

## Alternatives rejected

- **Renaming or removing IDs and migrating stored data**: a migration can rewrite this server's data, but not exported setup files or copies held on a device that is offline
- **Opaque IDs such as UUIDs**: agents write setups, and people read them, so an ID should say which exercise it is

## Consequences

- A poorly chosen ID stays, even after its name is corrected
- Tests catch repeated and malformed IDs. They don't catch a changed or removed one, so review has to
- Custom exercises will need IDs that can't collide with built-in ones, including built-ins added later. This record doesn't decide how
