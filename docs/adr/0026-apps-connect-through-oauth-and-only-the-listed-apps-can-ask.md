---
date: 2026-12-31
topics: ["sign-in", "connected-apps"]
paths: ["src/lib/server/oauth/**", "src/lib/server/mcp/**", "src/lib/server/auth/cross-site.ts", "src/lib/server/auth/return-to.ts", "src/routes/oauth/**", "src/routes/mcp/**", "src/routes/.well-known/**", "src/hooks.server.ts", "vite.config.ts"]
amends: [10]
amended_by: [27, 28, 30]
---

# Apps connect through OAuth, and only the listed apps can ask

## Context

People want their own AI to read their training and suggest changes to it. Claude reads other services over MCP and signs in to them with OAuth. Its servers call Ironaut over the internet, so the install has to be public. Sign-in, 2FA and sessions are our own (see 0010 and 0020). This adapts Macronaut's ADRs 0014 and 0055, whose code Ironaut copies.

## Decision

**Libraries**

- `oidc-provider` does the OAuth protocol. Its own sessions and pages aren't used: our sign-in and approval page decide, and its session records last for one exchange, in memory. `src/lib/server/oauth/provider.ts` is the only file that knows about it
- `@modelcontextprotocol/server` does MCP at `/mcp`

**Which apps**

- An app's ID is the address of a document that describes it (a Client ID Metadata Document). `allowedApps` in `src/lib/server/oauth/apps.ts` lists the IDs that work. It has one, which Claude's web, desktop and phone apps share
- That document is fetched only when someone who's signed in opens an approval, and only for a listed app. Redirects aren't followed
- An unknown app, or a redirect address that isn't exactly one in the document, gets an error page here. It's never fetched or redirected to
- Apps have no secret, so `none` is the only client authentication method. PKCE is required

**Tokens**

- Codes and tokens are random, and the database has only their SHA-256 hashes
- A code lasts 5 minutes and works once. An access token lasts an hour. A refresh token is replaced each time it's used, and using an old one ends the connection
- An access token opens only this install's `/mcp`. A session cookie never opens it
- `/mcp` gives each request its own MCP server, made for the token's person and scopes. Tools in `src/lib/server/mcp/tools.ts` use those, and never take a person from the app

**Addresses**

- They all come from `ORIGIN`, never from a request. Without it, connecting apps is off: the addresses that apps call answer 503 and the server's log says why. The rest of Ironaut works

**Changes to 0010**

- The public list gains `/mcp`, `/oauth/token`, `/oauth/revoke` and the three metadata addresses under `/.well-known/`. The approval page isn't on it
- Someone signed out who opens the approval page goes back to the same request after signing in. Sign-in returns to no other page
- SvelteKit's cross-site form check is off. `isCrossSiteForm` makes the same check in `src/hooks.server.ts`, on every request, and lets only `/oauth/token` and `/oauth/revoke` through. Apps' servers post forms there with no `Origin` header. Neither reads cookies, so another site gains nothing by posting to them. This replaces 0010's rejection of Macronaut's check, which was only because Ironaut had no token endpoint

## Alternatives rejected

- **`@node-oauth/oauth2-server`**: Macronaut found that it has no metadata documents, resource indicators or revocation. We'd have to write those security checks ourselves
- **Writing the protocol ourselves**: mistakes in it let people in, and a maintained library already does it
- **Letting apps register themselves (Dynamic Client Registration)**: MCP has deprecated it and Claude doesn't need it. It would let anyone on the internet add rows to the database
- **Any app with a metadata document**: anyone can publish one, so a stranger's app could ask for approval, and the server would fetch an address they chose
- **Signed tokens (JWTs)**: they'd keep working after a connection ends, unless each request also checked the database
- **SvelteKit's `trustedOrigins`**: it can't allow one address, or a request with no origin
- **Working addresses out from the request**: anyone can put another host in its headers

## Consequences

- An app that loses the reply to a refresh has to be connected again, because its old refresh token has been used
- Connecting needs the server to be able to reach claude.ai. Using `/mcp` afterwards doesn't
- If Claude's ID changes, nobody can make a new connection until `allowedApps` is updated
- `isCrossSiteForm` has to keep up with SvelteKit's own check. Removing it from the hook leaves every form open to other sites
- `oidc-provider` won't accept an app without a signing key, so it gets one that's made at start and kept in memory. It signs nothing
