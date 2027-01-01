# Connect Claude Code and Codex

Ask Claude Code or Codex for a new programme, or "what did I lift last week?", and it works from your own Ironaut. They use a key that you make in Ironaut. You choose whether a key can only read, or also [propose changes](agents.md#what-you-can-allow).

Any other tool works too, if it can use an MCP server over HTTP and send a fixed bearer token. Ironaut's tests use a scripted MCP client with a key, not Claude Code or Codex themselves.

For Claude on the web, on the desktop or on your phone, follow [Connect Claude](connect-claude.md). For ChatGPT, follow [Connect ChatGPT](connect-chatgpt.md), and for Gemini, [Connect Gemini](connect-gemini.md). Those don't take a key.

## Before you start

- The computer you run the tool on has to be able to reach Ironaut. The internet doesn't. An address that only works at home or over a VPN is fine
- `ORIGIN` doesn't have to be set
- What the tool reads is sent to the company that runs its model, such as Anthropic for Claude Code or OpenAI for Codex: your setup, exercises and workout history, with the names of the equipment you used, as far as your questions need them

## What you can allow

You pick one when you make a key:

- **Read only**: the tool can read your setup, exercises and workout history, with the names of the equipment you used. It can't change anything
- **Read and propose**: the tool can also suggest changes to your setup, which wait for you to accept them. It can add exercises and log workouts, and both take effect straight away

Neither can approve a change to your setup. [The full list](agents.md#what-you-can-allow).

## Make a key

1. In Ironaut, open **Settings**, then **Connections**
2. Press **Make a key**
3. Give it a name that tells you where it's used, such as "Codex on my laptop"
4. Under **What it can do**, pick **Read only** or **Read and propose**. Read only is selected to start with
5. Enter your password, and a 2FA code if you use one
6. Press **Make key**

The page shows the key. Under **Set it up**, pick **Claude Code**, **Codex** or **Other** to see the setup with your address and key filled in. Everything has a copy button. **The key is only shown once**. If you lose it, revoke it and make another.

Make one key for each tool and computer. Then you can revoke one without breaking the others.

Anyone who has a key can read your training until you revoke it. With Read and propose, they can also add to it. So treat it like a password. Run the setup commands yourself, in your own terminal, and don't paste the key into an AI chat, even one that's helping you set this up. Pasting a command that contains it can leave it in your shell's history.

## Set up Claude Code

Under **Set it up**, pick **Claude Code**. Press **Copy command** and run it in a terminal. It looks like this:

```sh
claude mcp add --transport http --scope user ironaut https://ironaut.example.com/mcp --header "Authorization: Bearer <key>"
```

`--scope user` makes it work in every project. Claude Code saves the key, unencrypted, in its own settings file: `~/.claude.json`.

## Set up Codex

Under **Set it up**, pick **Codex**. Press **Copy commands** and run them in a terminal. They look like this:

```sh
export IRONAUT_KEY="<key>"
codex mcp add ironaut --url https://ironaut.example.com/mcp --bearer-token-env-var IRONAUT_KEY
```

Codex saves the name `IRONAUT_KEY`, not the key. So the variable has to be set whenever Codex runs. `export` only sets it in that terminal, so add that line to your shell's startup file too, such as `~/.zshrc`.

If you'd rather edit `~/.codex/config.toml` yourself, set the variable, then press **Copy config** and add this in place of the second command:

```toml
[mcp_servers.ironaut]
url = "https://ironaut.example.com/mcp"
bearer_token_env_var = "IRONAUT_KEY"
```

## Set up something else

Under **Set it up**, pick **Other**. It shows the two things a tool needs:

- **Address**: `https://ironaut.example.com/mcp`
- **Header**: `Authorization: Bearer <key>`, sent with every request

## Check that it works

1. Start Claude Code or Codex. If it was already running, restart it
2. Type `/mcp`. `ironaut` should be in the list, and connected
3. Ask "what's my Ironaut setup?" and allow it to use Ironaut if it asks
4. Compare the answer with the **Setup** page

The Connections page then says when the key was last used. Next, [ask for a programme](agents.md#ask-for-a-programme).

## Change what a tool can do

A key keeps the access level it was made with. To change it:

1. [Make a key](#make-a-key) with the level you want
2. Take the old setup out of the tool, with the command under [Revoke a key](#revoke-a-key)
3. Set the tool up with the new key, and restart it. For Codex, change `IRONAUT_KEY` in your shell's startup file too
4. On the Connections page, revoke the old key

## If it doesn't connect

- **It can't reach the server**: open `https://ironaut.example.com/health` in a browser on the same computer. If that doesn't load, the tool can't get through either
- **It's refused, or asks you to sign in**: the key is wrong or has been revoked. Check that it's still on the Connections page. If it is, make a new one and set the tool up again
- **It works in one terminal but not in another**: with Codex, `IRONAUT_KEY` isn't set in the second one
- **It says it needs Read and propose**: its key doesn't allow what you asked. [Change what it can do](#change-what-a-tool-can-do)
- **Claude Code says `ironaut` already exists**: run `claude mcp remove --scope user ironaut`, then the setup again

## Revoke a key

1. In Ironaut, open **Settings**, then **Connections**
2. Find the key under **Keys** and press **Revoke**
3. Press **Revoke** again to confirm

The tool is refused from its next request. Then take the setup out of the tool:

```sh
claude mcp remove --scope user ironaut
codex mcp remove ironaut
```

For Codex, delete the `IRONAUT_KEY` line from your shell's startup file too.

A key has no end date. It lasts until you revoke it, your password is changed or reset, or your account is removed. Signing out of Ironaut doesn't revoke it.
