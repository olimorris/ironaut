---
date: 2026-12-31
topics: ["connected-apps", "sign-in"]
paths: ["src/lib/server/oauth/approval.ts", "src/lib/server/auth/own-proof.ts", "src/routes/oauth/authorize/**"]
---

# Allowing an app needs the password and any 2FA code

## Context

A connection outlives the session that made it, and "Sign out of all devices" doesn't end it. If being signed in were enough to press Allow, anyone holding an unlocked phone could link Ironaut to their own Claude account. This adapts Macronaut's ADR 0055.

## Decision

- Allow needs the account's password, and a 2FA code if 2FA is on, even just after signing in
- `withOwnProof` in `src/lib/server/auth/own-proof.ts` checks both, through `checkPassword` and `checkCode`. So wrong guesses count towards the same limits as everywhere else (see 0010 and 0020)
- The app's request and the picked level are checked first, so a request that can't be allowed doesn't use up a code
- The connection is saved in the transaction that checks the code, and only if the password is the one from when the request came in. A password change in the meantime stops it
- Nothing is stored before that. If Allow ends without a code for the app, the connection is deleted
- Refuse needs neither, and stores nothing

## Alternatives rejected

- **The session alone**: whoever holds the phone could make a connection that stays after its owner signs it out
- **Skipping it just after a sign-in**: it needs a rule for how recent is recent, for the sake of one field
- **Ending connections on "Sign out of all devices"**: the person would have to notice first, and the other account could read their data until then

## Consequences

- Someone who has just signed in with a code has to wait for the next one, or use a recovery code
- A new way to make a connection has to ask for the same proof
- `withOwnProof` repeats the password check in `src/lib/server/two-factor/manage.ts`, which is for changes to 2FA itself and always wants a code
