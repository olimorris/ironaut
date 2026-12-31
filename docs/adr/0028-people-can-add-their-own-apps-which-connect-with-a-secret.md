---
date: 2026-12-31
topics: ["connected-apps", "sign-in"]
paths: ["src/lib/server/oauth/**", "src/lib/server/auth/reset.ts", "src/routes/settings/connections/**"]
amends: [24, 26]
amended_by: [29]
---

# People can add their own apps, which connect with a secret and only their owner can approve

## Context

People want to connect apps that Ironaut doesn't list. Many speak MCP with OAuth and let a person type in a client ID and secret, and have no document to list in `allowedApps`. Some of them can't cope with a refresh token that's replaced: [Google's guide](https://developers.google.com/connected-apps/mcp/oauth) says a server "must avoid rotating the Refresh Token". This adapts Macronaut's ADR 0064.

## Decision

**Changes to 0026**

- "Only the listed apps can ask", "apps have no secret, so `none` is the only client authentication method" and "a refresh token is replaced each time it's used" now hold only for built-in apps. Claude and ChatGPT stay public clients, listed in `allowedApps`

**Changes to 0024**

- Removing an added app is one more way to end its connections
- A new password also removes every app the person added. `setPassword` calls `removeAllAddedApps` in the same transaction that ends their connections

**Added apps**

- A person can add an app in Settings, with a name and one `https` redirect address, which can be filled in or changed later. It gets a random ID and a secret of 256 random bits. The secret is shown once, and the database has only its SHA-256 hash
- Only the person who added it can approve it. To anyone else it doesn't exist, so they see the page for an unknown app and are never redirected
- The redirect address has to match exactly and PKCE is still required. It goes through the approval in 0023, with the access levels in 0022. The server never fetches anything for an added app
- The token and revocation endpoints take its secret by `client_secret_basic` or `client_secret_post`
- Its refresh token isn't replaced, and lasts as long as the connection, which still ends after 90 days without use or a year after approval. This is safe because refreshing also needs the secret
- Removing the app deletes it with its connections and tokens. It's also deleted with its person's account, through its foreign key
- There's no Dynamic Client Registration, and `registration_endpoint` isn't advertised

## Alternatives rejected

- **Letting anyone on the install approve an added app**: whoever added it chose where it answers, so they could send another person a link that gives them that person's training data
- **No secret, only PKCE**: apps like these ask for one, and without it a refresh token that isn't replaced would be enough on its own
- **Only one way of sending the secret**: apps differ in which they use, and the library accepts either at no extra cost
- **Replacing the refresh token, as for Claude and ChatGPT**: an app that follows Google's guide would use the old one again, which ends the connection
- **Keeping added apps on a new password**: someone who had the old password could have added one, and it would stay on the list
- **Asking for the password to add an app**: it can read nothing until approved, and approval asks
- **Dynamic Client Registration**: rejected in 0026 for reasons that still hold

## Consequences

- Someone who gets an added app's secret and refresh token can use the connection until it ends. A stolen refresh token isn't noticed by being used twice
- After a new password, the person has to add each app again and enter a new ID and secret
- `added-apps.ts` is part of the password reset command, which runs on plain Node, so it can't use SvelteKit's imports
- This has been tested only with stand-in requests, not with a real app
