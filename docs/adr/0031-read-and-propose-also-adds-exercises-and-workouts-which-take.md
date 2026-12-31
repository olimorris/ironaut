---
date: 2026-12-31
topics: ["connected-apps", "exercises", "history"]
paths: ["src/lib/server/oauth/scopes.ts", "src/lib/server/mcp/**", "src/routes/oauth/**"]
amends: [22]
---

# Read and propose also adds exercises and workouts, which take effect straight away

## Context

0022 says that Read and propose can only read, and suggest setup changes that wait for approval. `create_exercise` and `log_workout` came later. The [v1 spec](../spec/ironaut-v1.md) keeps to two access levels and puts both tools in the second. What they add is saved at once, so someone who picks that level has to be told before they allow it.

## Decision

This replaces 0022's description of what Read and propose allows. The rest of 0022 still applies.

- **Read and propose** can do three things beyond reading:
  - Add exercises to the person's own, which takes effect straight away
  - Log workouts in their history, which takes effect straight away
  - Suggest changes to the setup, which do nothing until the person approves them in Ironaut. The connection can't approve them itself
- Its label and scopes stay the same. `create_exercise` and `log_workout` need `ironaut:read` and `ironaut:propose`
- Its `meaning` in `ACCESS_LEVELS` says which of these take effect straight away and which wait for approval. A tool that lets the level do something new changes that text in the same pull request

## Alternatives rejected

- **A third level for adding exercises and workouts**: the spec has exactly two
- **Leaving the text as it was**: people would allow the connection believing that nothing it does takes effect without their approval

## Consequences

- The label mentions only proposing, so the text under it has to say the rest
- An agent can add a wrong workout or an exercise the person didn't want. No tool changes or removes either afterwards, so the person has to correct it in Ironaut
- Connections and keys that already have this level can use both tools without being approved again
