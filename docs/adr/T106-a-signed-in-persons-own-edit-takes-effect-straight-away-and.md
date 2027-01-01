---
date: 2027-01-01
topics: ["setup", "database"]
paths: ["src/lib/setup/edit/**", "src/lib/server/setups/**", "src/lib/server/history/setup-days.ts"]
amends: [14]
---

# A signed-in person's own edit takes effect straight away, and a workout's key never changes or gets reused

## Context

A person can now edit their own workouts by hand. Under 0014, the only ways into effect after the first revision are approving a proposal and restoring. Making someone approve the edit they've just made would be a second press for nothing. History also stores which workout each session was by its key in `programme.days`, with no link to the setup (see 0016), so a key that's used again would attach old sessions to a different workout.

## Decision

This replaces one part of 0014: approving and restoring are no longer the only ways a signed-in person changes which setup is in effect. Its other rules stand, as does the migration when the app starts (see 0015).

**Editing by hand**

- A signed-in person's own edit takes effect straight away, as one new revision, with no proposal. All the changes made before pressing Save are that one revision
- It's refused if the setup has changed since it was opened, or if it's invalid
- The save function is in `src/lib/server/setups/decide.ts` and follows the same rules as approving: it takes the request's cookies, checks the session itself and accepts no user ID
- Agents still only propose. Nothing under `/api/v1/` or `/mcp` can reach the save function

**Workout keys**

- A workout's key never changes. Renaming changes only its name
- A new workout never takes a key that's in the person's history. The server checks this when saving, whatever the browser sent
- Nor does it take the key of a workout removed in the same edit. Only the editing code can prevent that, because to the server it looks like the old workout, changed

## Alternatives rejected

- **Saving an edit as a proposal to approve**: the person would be approving what they had just written
- **Saving each change as it's made**: one editing session would take many presses of undo to reverse
- **Merging an edit into a setup that has moved on**: the same reason as for proposals in 0014
- **Making a workout's key from its current name**: renaming would cut it off from its history

## Consequences

- An edit puts waiting proposals out of date, so the editing page has to warn about one
- A key can stop matching its workout's name
- Only keys made by hand are checked against history. A proposed or imported setup can still use any key
