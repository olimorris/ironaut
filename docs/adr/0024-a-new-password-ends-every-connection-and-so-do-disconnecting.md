---
date: 2026-12-31
topics: ["connected-apps", "sign-in"]
paths: ["src/lib/server/oauth/connections.ts", "src/lib/server/auth/reset.ts", "src/routes/settings/connections/**"]
amended_by: [41]
---

# A new password ends every connection, and so do disconnecting and time

## Context

A connection lets an app use someone's data for months without them being there. They need to see what's connected and end it. Someone who changes their password because it was stolen expects everything opened with it to stop, and 0019 says that anything added later that lets someone in ends there too. This adapts parts of Macronaut's ADRs 0014, 0017 and 0058.

## Decision

A connection ends, with its codes and tokens, when:

- The person disconnects it on the Connections page. It asks for confirmation but no password. Each person sees and ends only their own
- Their password is changed or reset. `setPassword` calls `endAllConnections` in the same transaction, so 0019's list of what a new password ends now includes connections
- The app revokes it at `/oauth/revoke`, or a code or refresh token is used twice, since it may have been stolen
- It has gone 90 days without use, or a year since it was approved
- The person's account is deleted

Tokens are looked up on every request, so the app's next one is refused. Signing out, on one device or all of them, doesn't end a connection.

## Alternatives rejected

- **Leaving connections alone after a new password**: someone who got in with the old one could have made a connection, and would keep reading
- **Asking for the password to disconnect**: it would slow down someone stopping an app they don't recognise, and ending access puts nothing at risk
- **Ending connections on sign-out**: people sign out of a device, and the app isn't on it

## Consequences

- After a new password, the person has to connect every app again
- `src/lib/server/oauth/connections.ts` is part of the password reset command, which runs on plain Node. So it and what it imports can't use `$app/...`, and name files with their extensions
