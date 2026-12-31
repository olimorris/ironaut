---
date: 2026-12-31
topics: ["database", "sign-in"]
paths: ["src/hooks.server.ts", "src/lib/server/auth/**", "src/routes/(auth)/**", "src/lib/server/db/schema.ts"]
amended_by: [19, 20, 25, 26, 34]
---

# People sign in with a password, and every route is closed unless listed

## Context

An Ironaut install can be open to the internet, and holds the training data of a few people. It has to keep everyone else out, and each person's data private, without a mail server or any outside service. The app runs on Node and keeps its data in SQLite (see 0001 and 0002). Invites, 2FA and connected apps come later. This record adapts Macronaut's ADR 0006, whose code Ironaut copies.

## Decision

**Routes**

- Every request needs sign-in unless its path is in the public list in `src/hooks.server.ts`: `/setup`, `/sign-in` and `/health`. Remote functions always need it
- API routes are under `/api/`. Signed out, they answer 401 and everything else goes to `/sign-in`
- A page that needs sign-in is never prerendered, because prerendered pages skip the hook. The build fails if one is
- Replies to a signed-in person are `private, no-store`, unless the route sets its own `cache-control`
- SvelteKit's own check refuses forms from other sites, with its default settings

**Accounts**

- With no accounts, the server prints a setup code of 120 random bits each time it starts. It's kept in memory. Whoever enters it creates the admin account, then sign-up closes
- `createAccount` is the only code that creates accounts. Its `claim` argument checks the caller's right to, in the same transaction
- `finishSignIn` is the only way to a new session, so a further step such as 2FA goes there
- A table of personal data gets its user ID from the `userId()` helper in `schema.ts`. It's required, and deleting the user deletes the row

**Passwords and sessions**

- The code is our own small modules over Node's `node:crypto`, with no auth library
- Passwords are hashed with `crypto.argon2`, as Argon2id with 19 MiB of memory, 2 iterations and parallelism 1. Each hash is stored in the PHC format, which holds its parameters. New passwords have 15 to 1,000 characters
- A wrong password and an unknown account get the same reply, after the same work
- A session is a random 256-bit token in a cookie. The database has only its SHA-256 hash. In production the cookie is `__Host-`, `Secure`, `HttpOnly` and `SameSite=Lax`
- A session ends after 90 days without use, or a year after sign-in. The server checks both on every request

**Wrong guesses**

- They're counted in the database per account name typed (5 allowed) and per visitor address (20 allowed). The guess that reaches a limit starts a 30-second wait, which doubles with each further one up to 15 minutes. Counts are forgotten after 24 hours without a guess
- A username and an email count separately, whether or not the account exists. IPv6 addresses count per /64 network
- A device that has signed in to an account before has its own limit of 5 for that account, in place of the other two. A second cookie identifies it, and outlives signing out
- `visitorAddress` is the only auth code that reads the visitor's address. It uses SvelteKit's `getClientAddress()`

## Alternatives rejected

- **Better Auth**: Macronaut found that it stores session tokens unhashed (in 1.7.32), so a copy of the database would let someone in. It would also bring its own tables and routes, for features that aren't wanted yet
- **Lucia**: it's deprecated. Its author recommends writing sessions yourself, as here
- **An Argon2 package from npm**: Node has Argon2 built in, so it would be another native module to install for no gain
- **Signed tokens (JWTs) in place of stored sessions**: "Sign out" has to stop a copied cookie, which needs a check against the server's own list anyway
- **Checking sign-in on each page**: forgetting it on one new page would leave that page open
- **Macronaut's own cross-site form check**: it's there only to let OAuth's token endpoint through, and Ironaut has none
- **Letting whoever opens the site first create the admin**: on the internet, that could be a stranger
- **Locking an account after too many guesses**: anyone could lock its owner out for good
- **Only a wait, with no known devices**: someone who never stops guessing would keep the owner waiting for ever
- **One count for an account's username and email**: guessing at one, then seeing a wait on the other, would show that the account exists
- **Counting guesses in memory**: a restart would clear them
- **Deleting a person's rows table by table in code**: a new table that was forgotten would keep their data, or stop them being deleted

## Consequences

- A new page or API route is closed without doing anything. A new API route has to go under `/api/` to get a 401
- Production needs HTTPS, because the cookies are `Secure`. Some browsers make an exception for `localhost`
- The server has to know its own address, or SvelteKit refuses its forms as coming from another site. `ORIGIN` sets it
- Behind a proxy, every visitor has the proxy's address until `ADDRESS_HEADER` is set. One person's wrong guesses could then make everyone on a new device wait
- On a new device, an account's owner may have to wait while someone is guessing at it
- Someone can guess at an account twice as often by using both its username and its email
- Until there's a way to reset a password, someone who forgets theirs can't get back in
