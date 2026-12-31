---
date: 2026-12-31
topics: ["connected-apps", "sign-in"]
paths: ["src/lib/server/keys/**", "src/lib/server/mcp/server.ts", "src/lib/server/auth/reset.ts", "src/routes/settings/connections/**"]
amends: [26]
---

# Agents that can't sign in use keys, which open only /mcp and end with a new password

## Context

0026 lets apps connect with OAuth, and only Claude's web, desktop and phone apps are listed. People also want to use Claude Code and Codex, which run on their own computer and can send a fixed bearer token. They may use them with an install that has no public address and no `ORIGIN`. This adapts Macronaut's ADR 0017, and the part of its 0058 about new passwords.

## Decision

**Keys**

- A key is a fixed token that a person makes in Settings > Connections, for any tool that can send one to `/mcp`. OAuth stays the way for apps that can sign in
- It opens only `/mcp`, and only its owner's data. Pages and API routes ignore it
- It has one of the two access levels in 0022, stored as scopes like a connection's, and tools check them the same way. `ACCESS_LEVELS` is the list for both, so a new level is offered for keys too. No key can approve a setup change
- Making one needs the password, and a 2FA code if 2FA is on. `withOwnProof` checks them, as it does for allowing an app (see 0023)
- It's `ironaut_` and 256 random bits. The database has only its SHA-256 hash, so it's shown once, in the reply that makes it. That reply is `no-store`
- It has no end date and can't be edited. It lasts until it's revoked, its owner gets a new password or their account is removed
- Keys are taken out of the request's body and the MCP library's errors, because either can end up in what `/mcp` logs

**Ending them**

- The Connections page lists a person's own keys, with when each was last used, and revokes any of them without asking for the password
- A new password ends every key and connection the person has, whether they changed it or it was reset. `setPassword` does both in the transaction that sets the password (see 0019 and 0024)

**Changes to 0026**

- An OAuth access token is no longer the only thing that opens `/mcp`. A key does too. A session cookie still doesn't
- Keys work without `ORIGIN`. `/mcp` still answers 503 to anything else then. A token that starts with `ironaut_` and isn't a working key gets 401, with or without `ORIGIN`

## Alternatives rejected

- **OAuth for Claude Code and Codex**: it needs `ORIGIN`, and would mean listing more apps and allowing redirects to the person's own computer. A key is enough for a tool they run themselves
- **The password or a session cookie as the token**: either opens the whole account, including approving setup changes
- **Signed tokens (JWTs)**: they'd keep working after being revoked, unless each request also checked the database
- **Storing keys so that they can be shown again**: a copy of the database would open everyone's data
- **Argon2 for the hash**: it protects secrets that people choose. 256 random bits can't be guessed from a fast hash, and it would slow down every request
- **An end date**: tools would stop working with no clear reason. The page shows when each key was last used instead
- **A separate list of levels for keys**: Macronaut had one and later dropped it

## Consequences

- Someone who gets a key can use it until it's revoked. The only sign is when it was last used
- Claude Code saves the key unencrypted in its settings file, and Codex reads it from an environment variable
- After a new password, the person has to connect every app and set up every tool again
- `src/lib/server/keys/keys.ts` is part of the password reset command, which runs on plain Node. So it and what it imports can't use `$app/...`, and name files with their extensions
