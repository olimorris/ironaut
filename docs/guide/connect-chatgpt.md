# Connect ChatGPT

Ask ChatGPT for a new programme, or "what did I lift last week?", and it works from your own Ironaut. You choose whether it can only read, or also [propose changes](agents.md#what-you-can-allow).

Ironaut has been tested against a stand-in for ChatGPT, not yet against ChatGPT itself. If a step here doesn't match what you see, follow [OpenAI's help page](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), which changes often.

## Before you start

- You need a ChatGPT plan that allows custom MCP servers. On 1 January 2027, OpenAI's help page said that's Business and Enterprise/Edu. On Business, only admins and owners can create them. On Enterprise/Edu, admins and owners can, and members they give permission to
- Use ChatGPT on the web to connect. OpenAI says custom servers aren't available on mobile
- Ironaut has to be reachable from the public internet over HTTPS. ChatGPT connects from OpenAI's servers, not from your computer, so an address that only works at home or over a VPN won't do
- `ORIGIN` has to be set to the address people open. The [install guide](install.md) sets it for the public setups. Without it, connecting apps is off
- What ChatGPT reads is sent to OpenAI: your setup, exercises and workout history, with the names of the equipment you used, as far as your questions need them

## What you can allow

You pick one when you connect:

- **Read only**: ChatGPT can read your setup, exercises and workout history, with the names of the equipment you used. It can't change anything
- **Read and propose**: ChatGPT can also suggest changes to your setup, which wait for you to accept them. It can add exercises and log workouts, and both take effect straight away

Neither can approve a change to your setup. [The full list](agents.md#what-you-can-allow).

## Connect it

1. In ChatGPT on the web, open **Plugins**
2. Select the plus button, then **Add custom MCP server**
3. Enter a name, such as Ironaut
4. Under **Connection**, enter your Ironaut address with `/mcp` on the end:

   ```
   https://ironaut.example.com/mcp
   ```

   Type it exactly, with `https://` and nothing after `/mcp`. A slash on the end stops it working. Ironaut shows this address in **Settings**, then **Connections**

5. Set up authentication with OAuth. There's no client ID or secret to type in. If ChatGPT asks how to register, pick **CIMD** (Client ID Metadata Document), not dynamic registration (DCR), which Ironaut doesn't have
6. Accept the risk warning, then select **Create as a plugin**
7. When ChatGPT opens Ironaut, sign in with your password, and your 2FA code if you use one. If you're already signed in, you skip this
8. The page asks "Let ChatGPT use Ironaut?". Check that it names your account and `chatgpt.com`
9. Pick **Read only** or **Read and propose**. Read only is selected to start with
10. Enter your password, and a 2FA code if you use one. Allow asks for them even if you've just signed in. A code works once, so if you've just signed in with one, wait for the next
11. Press **Allow**

You're sent back to ChatGPT, and it's connected. A connection only ever reaches the training of the person who signed in to Ironaut and pressed **Allow**.

## Check that it works

Start a new chat, type `@`, pick the plugin and ask "what's my Ironaut setup?". Compare the answer with the **Setup** page.

Then [ask for a programme](agents.md#ask-for-a-programme).

## Change what ChatGPT can do

A connection keeps the access level you picked. To change it:

1. In Ironaut, open **Settings**, then **Connections**
2. Find ChatGPT under **Connected apps**, press **Disconnect**, then **Disconnect** again
3. Connect it again in ChatGPT, and pick the level you want. If ChatGPT doesn't ask you to sign in again, remove the plugin and add it as above

## If it doesn't connect

- **There's no way to add a custom MCP server**: check your plan and your role under [Before you start](#before-you-start)
- **ChatGPT can't reach the server**: open `https://ironaut.example.com/.well-known/oauth-protected-resource/mcp` on your phone with Wi-Fi off. You should see a few lines that include your address. If they say connecting apps is turned off, set `ORIGIN`
- **It works in your browser but not in ChatGPT**: a firewall or a Cloudflare rule that blocks bots can stop ChatGPT connecting. Let [OpenAI's addresses](https://openai.com/chatgpt-connectors-oauth.json) through
- **Ironaut says it doesn't know the app**: check that you picked **CIMD**. Your server also has to be able to reach `chatgpt.com`
- **ChatGPT says it needs Read and propose**: its access level doesn't cover what you asked. [Change it](#change-what-chatgpt-can-do)
- **The address in ChatGPT is different from `ORIGIN`**: they have to match. Remove the plugin and add it again with the right one

## Stop ChatGPT using your training

In Ironaut, open **Settings**, then **Connections**, and **Disconnect** ChatGPT. Removing the plugin in ChatGPT stops you using it there, but Ironaut only ends the connection if ChatGPT tells it to, so disconnect it in Ironaut too.

A connection also ends:

- After 90 days without use, or a year after you allowed it
- When your password is changed or reset
- When your account is removed

Signing out of Ironaut doesn't end it.
