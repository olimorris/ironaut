# Connect Gemini

Ask Gemini for a new programme, or "what did I lift last week?", and it works from your own Ironaut. You choose whether it can only read, or also [propose changes](agents.md#what-you-can-allow).

**This hasn't been confirmed with the real Gemini.** Ironaut has only been tested against a stand-in, and relies on a way of identifying itself that Google doesn't document. If a step here doesn't match what you see, follow [Google's help page](https://support.google.com/gemini/answer/17209137), which may have changed.

## Before you start

- On 1 January 2027, Google's help page said you have to be 18 or over, in the US, and using a personal Google Account, not a work or school one. **History** has to be on in Gemini, and custom apps are only in English
- Use Gemini on the web to connect. Once it's connected, it works in the Gemini mobile app too
- Ironaut has to be reachable from the public internet over HTTPS. Gemini connects from Google's servers, not from your computer, so an address that only works at home or over a VPN won't do
- Your server has to be able to reach `accountlinking.google.com`, where Google describes Gemini
- `ORIGIN` has to be set to the address people open. The [install guide](install.md) sets it for the public setups. Without it, connecting apps is off
- What Gemini reads is sent to Google: your setup, exercises and workout history, with the names of the equipment you used, as far as your questions need them

## What you can allow

You pick one when you connect:

- **Read only**: Gemini can read your setup, exercises and workout history, with the names of the equipment you used. It can't change anything
- **Read and propose**: Gemini can also suggest changes to your setup, which wait for you to accept them. It can add exercises and log workouts, and both take effect straight away

Neither can approve a change to your setup. [The full list](agents.md#what-you-can-allow).

## Connect it

1. On [gemini.google.com](https://gemini.google.com), open **Settings**, then **Connected Apps**
2. Under **Custom apps**, select **Add a custom app**
3. Enter your Ironaut address with `/mcp` on the end:

   ```
   https://ironaut.example.com/mcp
   ```

   Type it exactly, with `https://` and nothing after `/mcp`. A slash on the end stops it working. Ironaut shows this address in **Settings**, then **Connections**

4. Leave **Advanced features** alone. There's no ID or secret to type in
5. Select **Next**
6. When Gemini opens Ironaut, sign in with your password, and your 2FA code if you use one. If you're already signed in, you skip this
7. The page asks "Let Gemini use Ironaut?". Check that it names your account and `oauth-redirect.googleusercontent.com`, which is Google's
8. Pick **Read only** or **Read and propose**. Read only is selected to start with
9. Enter your password, and a 2FA code if you use one. Allow asks for them even if you've just signed in. A code works once, so if you've just signed in with one, wait for the next
10. Press **Allow**

You're sent back to Gemini, and it's connected.

### If someone sent you the link

**Press Refuse.** Only allow Gemini if you've just added Ironaut in your own Gemini, as above.

Anyone with a Google Account can start connecting their Gemini to your Ironaut, then send you the page that asks you to allow it. If you allowed it, their Gemini could use your account. Ironaut can't tell whose Gemini is asking.

If you've already allowed one, [disconnect it](#stop-gemini-using-your-training).

## Check that it works

Type `@`, pick the app and ask "what's my Ironaut setup?". Compare the answer with the **Setup** page.

Then [ask for a programme](agents.md#ask-for-a-programme).

## Change what Gemini can do

A connection keeps the access level you picked. To change it:

1. In Ironaut, open **Settings**, then **Connections**
2. Find Gemini under **Connected apps**, press **Disconnect**, then **Disconnect** again
3. In Gemini, remove the custom app and add it again as above. Pick the level you want

## If it doesn't connect

- **There's no way to add a custom app**: check Google's limits under [Before you start](#before-you-start)
- **Gemini can't reach the server**: open `https://ironaut.example.com/.well-known/oauth-protected-resource/mcp` on your phone with Wi-Fi off. You should see a few lines that include your address. If they say connecting apps is turned off, set `ORIGIN`
- **It works in your browser but not in Gemini**: a firewall or a Cloudflare rule that blocks bots can stop Gemini connecting. Let Google's servers through
- **Ironaut says it doesn't know this app, couldn't read its details, or that it asked to send you to an address that isn't one of its own**: check that your server can reach `accountlinking.google.com`, and that **Advanced features** was left alone. If both are right, Google may have changed how Gemini identifies itself, which stops new connections until Ironaut is updated. [Upgrade](install.md#upgrade), then try again
- **Gemini says it needs Read and propose**: its access level doesn't cover what you asked. [Change it](#change-what-gemini-can-do)
- **The address in Gemini is different from `ORIGIN`**: they have to match. Remove the custom app and add it again with the right one

## Stop Gemini using your training

In Ironaut, open **Settings**, then **Connections**, and **Disconnect** Gemini. Removing the app in Gemini stops you using it there, but Ironaut only ends the connection if Gemini tells it to, so disconnect it in Ironaut too.

A connection also ends:

- After 90 days without use, or a year after you allowed it
- When your password is changed or reset
- When your account is removed

Signing out of Ironaut doesn't end it.
