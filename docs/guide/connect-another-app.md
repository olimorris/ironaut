# Connect another app

[Claude](connect-claude.md), [ChatGPT](connect-chatgpt.md) and [Gemini](connect-gemini.md) are built in, so follow their own guides instead.

Any other app can connect too, if it speaks MCP. There are two ways:

- **It signs in with OAuth and lets you type in a client ID and secret.** Add it in Ironaut first, as below
- **It can send a fixed bearer token.** [Make a key](connect-claude-code-and-codex.md#make-a-key) and [give it the address and header](connect-claude-code-and-codex.md#set-up-something-else). A key doesn't need a public address

An app that only registers itself (Dynamic Client Registration) can't connect by either, unless it also does one of the above.

Adding your own app has been tested with stand-in requests, not with a real app. The names of the buttons and fields in yours will differ, so follow its own help too.

## Before you start

- Ironaut has to be reachable from the public internet over HTTPS, if the app connects from its company's servers. Many do
- `ORIGIN` has to be set to the address people open. The [install guide](install.md) sets it for the public setups. Without it, you can't add an app
- What the app reads is sent to the company that runs it: your setup, exercises and workout history, with the names of the equipment you used, as far as your questions need them

## Add it

The app has a **redirect address**, which is where Ironaut sends you back after you allow it. Ironaut only ever sends you to the exact address you give it. It has to start with `https://`. Some apps show it before they ask for an ID, and some only after. Either order works.

In the app:

1. Start adding an MCP server. Some apps call it a custom app or a connector
2. Enter your Ironaut address with `/mcp` on the end:

   ```
   https://ironaut.example.com/mcp
   ```

3. Find where the client ID and secret go. They may be under advanced settings

### If you can copy the redirect address first

1. In Ironaut, open **Settings**, then **Connections**, and press **Add another app**
2. Enter a **Name**, and paste the **Redirect address**
3. Press **Add app**
4. Copy the **ID** and **Secret** into the app. The secret is only shown once
5. Carry on in the app

### If the app only shows it after you enter an ID

1. In Ironaut, open **Settings**, then **Connections**, and press **Add another app**
2. Enter a **Name**, leave **Redirect address** blank and press **Add app**
3. Copy the **ID** and **Secret** into the app. The secret is only shown once
4. Copy the redirect address the app now shows
5. In Ironaut, press **add the address here**, or go to **Connections** and press **Add its redirect address** under the app. Paste it and press **Save address**
6. Carry on in the app

Until the address is saved, trying to connect shows a page that says it's missing. You can change it later with **Change its redirect address**. The ID and secret stay the same.

If you lose the secret, remove the app and add it again.

## Allow it

1. When the app opens Ironaut, sign in with your password, and your 2FA code if you use one. If you're already signed in, you skip this
2. The page asks to let the app use Ironaut, under the name you gave it. Check that it names your account, and where you go next
3. Pick **Read only** or **Read and propose**. They're explained in [Use an AI agent](agents.md#what-you-can-allow)
4. Enter your password, and a 2FA code if you use one. A code works once, so if you've just signed in with one, wait for the next
5. Press **Allow**

Only you can allow an app you added. Anyone else who opens its request is told Ironaut doesn't know it. To let someone else use the same kind of app, they add their own.

Then [ask for a programme](agents.md#ask-for-a-programme).

## Change what it can do

Under **Connected apps** in **Connections**, press **Disconnect** next to it, then **Disconnect** again. Connect it again from the app, and pick the level you want.

## Stop it using your training

- **Disconnect** under **Connected apps** ends that connection. The app stays under **Apps you added**, so you can connect it again with the same ID and secret
- **Remove** under **Apps you added**, then **Remove** again, deletes the app along with its connections. It's refused from its next request. To use it again, add it again and enter a new ID and secret

Removing Ironaut from the app doesn't necessarily tell Ironaut, so disconnect or remove it here too. What the app has already read stays with the company that runs it.

A connection also ends after 90 days without use, or a year after you allowed it.

## After a password change

Changing or resetting your password ends every connection, and **removes every app you added**. Add the app again, and put the new ID and secret into it. You may need to remove the old one in the app first.

## If it doesn't connect

- **Ironaut says the app still needs its redirect address**: add it under **Apps you added**
- **Ironaut says it asked to send you to an address that isn't one of its own**: the saved redirect address differs from the app's. Copy it again and use **Change its redirect address**
- **Ironaut says it doesn't know the app**: check the ID, and that you're signed in to Ironaut as the person who added it
- **The app says the ID or secret is wrong**: paste them again, or remove the app and add it again
- **The app can't reach the server**: open `https://ironaut.example.com/.well-known/oauth-protected-resource/mcp` on your phone with Wi-Fi off. You should see a few lines that include your address
- **The app says it has to register itself**: Ironaut doesn't support Dynamic Client Registration. The app has to accept a typed-in ID and secret, or a key
