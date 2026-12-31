---
date: 2026-12-31
topics: ["sign-in"]
paths: ["src/lib/server/auth/**", "src/routes/settings/**", "scripts/reset-password.ts", "scripts/account.ts"]
amends: [10]
---

# Every new password goes through one function that ends the person's other sessions

## Context

ADR 0010 left no way to change a password or to reset a forgotten one. People change a password when they think someone else knows it, so whoever got in with the old one has to be put out. There's no mail server to send a reset link with. This adapts Macronaut's ADR 0058.

## Decision

This adds to 0010, and replaces its consequence that someone who forgets their password can't get back in. The rest of 0010 stands.

- `setPassword` in `src/lib/server/auth/reset.ts` is the only code that sets a new password for an existing account. Its comment lists everything a new password ends: the person's sessions, and the counts and waits from wrong guesses at their account
- Anything added later that lets someone in, such as an app connection or a key, ends there too
- Someone changing their own password at `/settings/password` gives the current one, which counts towards the limits on wrong guesses. The device they use stays signed in
- If the password was changed by something else while the current one was being checked, their change is refused. So it can't undo a reset
- Whoever runs the server resets a forgotten password with `node scripts/reset-password.ts <email or username>`. That ends every session of the person
- The command asks for the password, or reads it from one line of input. It's never an argument
- The command runs with plain Node and the production dependencies. So nothing `reset.ts` imports can use `$app`, and its imports name their file extensions

## Alternatives rejected

- **Leaving other sessions signed in after a change**: someone who got in with the old password would stay in
- **Signing out the device used for the change too**: its user has just proved who they are
- **Separate code for the page and the command**: one of them would miss something added later
- **The password as a command argument**: it would be in the shell's history and visible to other users of the machine
- **A reset link by email**: it needs a mail server, which 0010 rules out
- **Letting an admin reset someone's password in the app**: an admin's session, if taken over, would open every account

## Consequences

- Resetting a password needs access to the server
- The command needs `scripts/`, `drizzle/`, `src/lib/server/` and `src/lib/weight.ts` beside `package.json` and `node_modules`. The Docker image has only the built app, so the command can't run inside it until the `Dockerfile` copies those
- Devices the person has signed in on before are still recognised, so they keep their own limit on wrong guesses
