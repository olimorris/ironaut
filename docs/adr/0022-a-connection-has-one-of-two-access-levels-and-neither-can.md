---
date: 2026-12-31
topics: ["connected-apps", "setup"]
paths: ["src/lib/server/oauth/**", "src/lib/server/mcp/**", "src/routes/oauth/**"]
amended_by: [31]
---

# A connection has one of two access levels, and neither can approve a setup change

## Context

An agent should be able to look at someone's training without being able to touch it, or to suggest changes if they want that. Only a signed-in person can put a change to their setup into effect (see 0014). Apps often ask for every scope there is, and for some that Ironaut doesn't have, such as `openid`. This adapts Macronaut's ADR 0015 and the permission part of 0022.

## Decision

**The levels**

- **Read only** is `ironaut:read`: the person's setup, workout history, equipment and exercises
- **Read and propose** is `ironaut:read ironaut:propose`. It can also suggest changes to the setup, which do nothing until the person approves them in Ironaut. `ironaut:propose` is never given alone
- No level can approve, reject or restore a setup, and no scope for that is to be added. The text for both levels says that the connection can't approve a setup change
- `ACCESS_LEVELS` in `src/lib/server/oauth/scopes.ts` lists them. Read only is selected until the person picks the other
- `/mcp` answers 403 to a token without `ironaut:read`, because both levels include it. Each tool checks any other scope it needs

**Narrowing a request**

- Scopes Ironaut doesn't have are dropped before the approval page. `oidc-provider` checks the request as the app sent it, and they're dropped after that
- The page offers only the levels that are wholly within what's left, so it never offers more than the app asked for. A request that names no scope is offered both
- A request with no complete level in it, such as `ironaut:propose` alone, is refused with `invalid_scope`
- The connection and its tokens get the level the person picked. The request is narrowed to it before the code is made. Otherwise `oidc-provider` would find the rest missing from the connection, and ask again
- A connection keeps its level. Changing it means approving the app again
- The 401 from `/mcp` names no scope. An app asks for exactly the ones it names, which would hide Read and propose

## Alternatives rejected

- **Giving an app all it asks for**: an app that asks for every scope could never be connected as Read only
- **Refusing any request with an unknown scope**: the app couldn't connect at all, though it could work with what it's given
- **Dropping scopes before the library reads the request**: the library refuses a `nonce` without `openid`, so an app that sends both would be turned away
- **A level that can approve changes**: an agent could then change what someone trains without them seeing it, which 0014 rules out

## Consequences

- An app that can't work without a dropped scope finds out from the token reply, after the person has pressed Allow
- A new level is an entry in `ACCESS_LEVELS`, and people have to approve the app again to get it
