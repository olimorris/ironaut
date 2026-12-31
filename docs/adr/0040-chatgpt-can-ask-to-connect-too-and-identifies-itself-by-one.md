---
date: 2026-12-31
topics: ["connected-apps", "sign-in"]
paths: ["src/lib/server/oauth/apps.ts", "src/lib/server/oauth/provider.ts", "src/lib/server/oauth/endpoints.ts"]
amends: [26]
amended_by: [42]
---

# ChatGPT can ask to connect too, and identifies itself by one fixed ID

## Context

People who use ChatGPT want to connect it as Claude connects. [OpenAI's docs](https://developers.openai.com/plugins/build/auth) say ChatGPT identifies itself by one fixed document, `https://chatgpt.com/oauth/client.json`, only with a server that says who issued each answer. With any other server it makes an ID and redirect address for each connection, which a fixed list can't hold.

That document names `private_key_jwt` as its method, and `none` as one it also supports. This adapts Macronaut's ADR 0060.

## Decision

**Changes to 0026**

Only "`allowedApps` lists the IDs that work. It has one" changes. It has two: Claude's and ChatGPT's. The list stays closed, with no registration.

**Rules**

- ChatGPT sends no secret, so `none` is how it authenticates at the token and revocation endpoints. PKCE is what proves a code is its own. The library takes `none` for ChatGPT's document without changes
- ChatGPT's fixed ID depends on three things, which must all stay true:
  - the server's metadata has `authorization_response_iss_parameter_supported: true`
  - every answer sent back to an app, errors included, has an `iss` that is exactly the metadata's `issuer`
  - the protected resource metadata's `authorization_servers` has that same issuer
- The server still fetches only the listed documents. It doesn't fetch ChatGPT's keys, logo or address list
- It gets the access levels in 0022, the approval in 0023 and the endings in 0024, as Claude does. Its refresh token is replaced each time it's used

## Alternatives rejected

- **Accepting `private_key_jwt`**: the server would have to fetch ChatGPT's keys and check signatures, and ChatGPT's document says it also connects with `none`
- **Dynamic Client Registration**: rejected in 0026 for reasons that still hold
- **Allowing any `chatgpt.com` ID made for one connection**: the list would become a pattern, and the server would fetch addresses that whoever asks can vary

## Consequences

- Connecting ChatGPT needs the server to be able to reach chatgpt.com
- A change that loses one of the three issuer rules stops new ChatGPT connections. Tests in `oauth.test.ts` cover them
- If ChatGPT changes its ID or its redirect address, or drops `none`, nobody can make a new connection until Ironaut is updated
- This has been tested only against a stand-in, not the real ChatGPT
