# Connect Claude

Ask Claude for a new programme, or "what did I lift last week?", and it works from your own Ironaut. You choose whether it can only read, or also [propose changes](agents.md#what-you-can-allow).

Ironaut's tests use a stand-in for Claude. If a step here doesn't match what you see, follow [Claude's help page](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), which may have changed.

For Claude Code, follow [Connect Claude Code and Codex](connect-claude-code-and-codex.md) instead.

## Before you start

- Ironaut has to be reachable from the public internet over HTTPS. Claude connects from Anthropic's servers, not from your phone or computer, so an address that only works at home or over a VPN won't do
- `ORIGIN` has to be set to the address people open. The [install guide](install.md) sets it for the public setups. Without it, connecting apps is off
- What Claude reads is sent to Anthropic: your setup, exercises and workout history, with the names of the equipment you used, as far as your questions need them

## What you can allow

You pick one when you connect:

- **Read only**: Claude can read your setup, exercises and workout history, with the names of the equipment you used. It can't change anything
- **Read and propose**: Claude can also suggest changes to your setup, which wait for you to accept them. It can add exercises and log workouts, and both take effect straight away

Neither can approve a change to your setup. [The full list](agents.md#what-you-can-allow).

## Add it on the web

On 1 January 2027, Claude's help page said custom connectors work on Free, Pro, Max, Team and Enterprise plans, and that Free allows one. On Team and Enterprise, an Owner adds the connector for the organisation first, then each person connects their own account.

1. In Claude, open [Connectors](https://claude.ai/customize/connectors)
2. Select **Add**, then **Add custom connector**
3. Enter your Ironaut address with `/mcp` on the end, then select **Continue**:

   ```
   https://ironaut.example.com/mcp
   ```

   Type it exactly, with `https://` and nothing after `/mcp`. A slash on the end stops it working. Ironaut shows this address in **Settings**, then **Connections**

4. Keep the name, and pick **OAuth** as the sign-in method. There's no client ID or secret to type in
5. Select **Add**, then **Connect**. Claude opens Ironaut
6. Sign in with your password, and your 2FA code if you use one. If you're already signed in, you skip this
7. The page asks "Let Claude use Ironaut?". Check that it names your account and `claude.ai`
8. Pick **Read only** or **Read and propose**. Read only is selected to start with
9. Enter your password, and a 2FA code if you use one. Allow asks for them even if you've just signed in. A code works once, so if you've just signed in with one, wait for the next
10. Press **Allow**

You're sent back to Claude, and it's connected. Each person who uses your Ironaut does this with their own Claude account, and only ever sees their own training.

## Use it on your phone

There's nothing more to set up. Sign in to the Claude app with the same account, and the connector is there.

## Check that it works

Start a new chat and ask "what's my Ironaut setup?". Allow Claude to use Ironaut if it asks, and compare the answer with the **Setup** page.

Then [ask for a programme](agents.md#ask-for-a-programme).

## Change what Claude can do

A connection keeps the access level you picked. To change it:

1. In Ironaut, open **Settings**, then **Connections**
2. Find Claude under **Connected apps**, press **Disconnect**, then **Disconnect** again
3. In Claude, connect Ironaut again and pick the level you want

## If it doesn't connect

- **Claude can't reach the server**: open `https://ironaut.example.com/.well-known/oauth-protected-resource/mcp` on your phone with Wi-Fi off. You should see a few lines that include your address. If they say connecting apps is turned off, set `ORIGIN`
- **It works in your browser but not in Claude**: a firewall or a Cloudflare rule that blocks bots can stop Claude connecting. Let [Anthropic's addresses](https://platform.claude.com/docs/en/api/ip-addresses) through
- **Ironaut says it doesn't know this app, or couldn't read its details**: your server has to be able to reach `claude.ai`
- **Claude says it needs Read and propose**: its access level doesn't cover what you asked. [Change it](#change-what-claude-can-do)
- **The address in Claude is different from `ORIGIN`**: they have to match. Remove the connector and add it again with the right one

## Stop Claude using your training

In Ironaut, open **Settings**, then **Connections**, and **Disconnect** Claude. Removing the connector in Claude stops you using it there, but Ironaut only ends the connection if Claude tells it to, so disconnect it in Ironaut too.

A connection also ends:

- After 90 days without use, or a year after you allowed it
- When your password is changed or reset
- When your account is removed

Signing out of Ironaut doesn't end it.
