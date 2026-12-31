---
date: 2026-12-31
topics: ["sign-in", "database"]
paths: ["src/lib/server/invites/**", "src/lib/server/auth/**", "src/lib/server/db/schema.ts", "src/routes/(auth)/invite/**", "src/routes/settings/people/**"]
amends: [10]
---

# People join through one-time invite links, and removing someone deletes all their data

## Context

Sign-up closes once the admin exists (see [0010](0010-people-sign-in-with-a-password-and-every-route-is-closed.md)). The admin needs a way to let a few more people in, and to remove them. Ironaut has no mail server. This adapts Macronaut's ADR 0009, whose code Ironaut copies.

## Decision

This adds to 0010. It puts `/invite` on 0010's public list, and gives a second way to create an account after sign-up has closed. The rest of 0010 stands.

**Invites**

- The admin makes a link and sends it themselves. It isn't tied to a name or an email, and always creates a member, never an admin
- A link works once and expires after 3 days. Creating an account uses it up, and opening it doesn't
- The invite is used up in the transaction that adds the account, through the `claim` that `createAccount` takes. Two people sending the same link at once get one account between them
- The token is 256 random bits, and the database has only its SHA-256 hash. So the full link is shown once, when it's made
- Used, cancelled and expired invites stay in the database, so that the page can say which one a link is. An invite doesn't record who used it
- The state of the link is checked before anything else in the form, so a dead link can't be used to find out which usernames are taken
- The public list is matched exactly, so the token is in the query, not the path. The page sends `Referrer-Policy: no-referrer`, and the app never logs the token

**Removing a person**

- Only the admin can, and never themselves. `requireAdmin` guards each page and action that's only for the admin
- It deletes their account and all their data, in one transaction. Nothing they made is kept for anyone else
- Every table of personal data must be deleted along with its user. It gets its user ID from `userId()` in `schema.ts`, which cascades. A test in `src/routes/settings/people/people.test.ts` fails for a table that doesn't, unless the test lists it with the reason it isn't personal
- Personal data that a foreign key can't reach is deleted in `removePerson`. So far that's only the counts of wrong passwords and wrong 2FA codes, which are stored under hashes

## Alternatives rejected

- **Sending invites by email**: it needs a mail server, which a self-hosted install may not have
- **Storing the link so that it can be copied again**: a copy of the database would let someone join
- **Using the link up when it's opened**: a chat app's link preview would use it up before the person saw it
- **Deleting invites once they stop working**: every dead link would look like a mistyped one
- **Keeping what a removed person made, as Macronaut does with foods**: those are shared, but Ironaut's setups, history and equipment each belong to one person
- **Deactivating the account and keeping its data**: someone who has left would still have their training stored here

## Consequences

- An admin who loses a link cancels it and makes another
- Anyone who gets hold of an unused link can join with it, until it's cancelled or expires
- Removing someone can't be undone in the app. Backups already taken still have their data (see [0008](0008-the-app-backs-up-its-own-database-and-cant-upgrade-it.md))
- Joining needs JavaScript. With `no-referrer`, browsers send a plain form post with the origin `null`, which SvelteKit refuses. The page keeps its button off until its script has loaded
- A proxy that logs full addresses would log the token. The bundled Caddy has no access log
