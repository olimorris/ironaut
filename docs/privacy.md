# Privacy

Ironaut runs on a server that you, or someone you trust, control. This page says what it stores, where, and what can leave that server.

Ironaut sends no usage statistics, no crash reports and no email. Nothing goes to the people who wrote it. What can leave your server is [listed below](#what-can-leave-the-server).

## Who can see what

- **You** see your own setup, history, equipment and added exercises
- **Agents you connect** can see [your training data](#connected-agents), and nobody else's
- **The admin** also sees each person's username and when they joined, and can remove them. The app shows the admin nobody else's training
- **Whoever runs the server** can read everything. The database and backups aren't encrypted

## What's stored on the server

It's all in one SQLite database file. With Docker it's on a volume called `data`.

- **Your account:** username, email if you gave one, a hash of your password, whether you're the admin, when you joined, your weight unit and when you last [cleared your data](#clearing-your-data)
- **Workouts:** each one's date, start time and day in your setup, and each set's exercise, equipment, weight, reps, whether it was a warm-up or reached failure, and when it was done. A workout [imported from Strong](guide/import-from-strong.md) that matches no day in your setup keeps the name it had in Strong. The file you import isn't kept
- **Edits to sets:** every earlier version of an edited set is kept, and a set you remove is hidden, not deleted
- **Your setup:** every version of it, and every proposed change, including rejected ones
- **Equipment:** names, types and weights, what each barbell weighs, and the plates you have. Removed equipment is kept, for your history
- **Added exercises:** names, equipment types and muscles
- **Signing in:** which devices are signed in or have signed in before, and counts of wrong guesses. Devices, and the usernames and addresses that guesses are counted against, are stored as hashes
- **Two-factor sign-in:** the key your authenticator app uses, **unencrypted**, and hashes of your unused recovery codes
- **Connected apps:** each one's name, ID (for Claude, ChatGPT and Gemini, a web address), access level, when you connected it and last used it, what it asked for when connecting, and hashes of its codes and tokens
- **Apps you added:** each one's name, redirect address, when you added it and a hash of its secret
- **Keys:** each one's name, access level, when you made it and last used it, and a hash of the key
- **Invites:** a hash of each link, and when it was made, expires, and was used or cancelled. Not who used it

The server's log, which `docker compose logs app` shows, has the setup code before the first account exists, backup messages and errors. Errors can include details of what went wrong. Ironaut keeps no log of requests. The bundled Caddy keeps no access log, though its error messages can include a visitor's address.

## Backups

- A full copy of the database is saved every night, and the last 14 are kept
- Another is saved before an upgrade changes how the database is laid out. These are kept until you delete them
- They're on your server: on a Docker volume called `backups`, or in the folder in `BACKUPS_PATH`. From source, they're in `backups/` next to the database
- They aren't encrypted, and hold the whole database, for everyone

## Clearing your data

You can clear your own data in **Settings** under **Clear data**. It can't be undone in the app. There are two choices:

- **Only workouts** deletes your workouts and their sets, with the earlier versions of edited sets and the sets you removed
- **All training data** also deletes your setup with its earlier versions and proposed changes, your equipment and the exercises you added. You then have the default setup and equipment again

Your account, sign-in, connected apps, keys and weight unit stay, and nobody else's data changes. Your devices remove their copies of what you cleared, unsent sets too, when they next reach the server. What your agents have already read stays with whoever runs those agents.

Backups taken before still hold what you cleared: nightly ones until 14 newer ones replace them, and pre-upgrade ones until they're deleted.

## Removing someone

Removing a person deletes their account and all their data from the database. Backups taken before still hold it: nightly ones until 14 newer ones replace them, and pre-upgrade ones until you delete them. Their apps and keys stop working, but what their agents have already read stays with whoever runs those agents. Their phone or computer keeps its saved data until it next reaches the server, and keeps any [unsent sets](#whats-stored-on-your-phone-or-computer).

## What's stored on your phone or computer

- **Cookies** that keep you signed in, hold a sign-in that's waiting for a two-factor code, and remember that this device has signed in before (up to 400 days, even after signing out)
- **Your Light or Dark choice**
- **The app's own files**, so that it opens without a connection
- **While you're signed in, what it takes to train without a connection.** It's kept from when you open the app, not only during a workout:
  - your setup
  - downloaded history: your recent workouts, and older ones that your targets depend on
  - the exercises, both built-in and added by you, your equipment with its bar weights, your plates and your weight unit
  - the workout in progress, and the sessions and sets logged on the device
  - finished workouts that you haven't yet saved to your setup or said no to, including any name you've typed for a new one
- **Sets that haven't been sent to the server**, including changes and removals, and any the server refused

**Signing out removes what's kept for training without a connection, and so does someone else signing in.** It's also removed if your sign-in ends some other way, once the app finds out. A device that's offline can't know, so if your sign-in ends while it is, the data stays until the app next reaches the server.

There's one exception. If the app closes before it has finished saving a change to the workout in progress, a copy of that workout can stay on the device until the app is next opened, even if you've signed out. It's then put back into your workout, or deleted if you've signed out, someone else has signed in or that workout is over.

**Sets that haven't been sent stay on the device after you sign out**, and you aren't asked about them. They're sent only when you sign in again on that device, and Ironaut doesn't show them to other accounts. They go once the server has them, if you discard a refused one, if you [clear your data](#clearing-your-data), or if you clear the site's data in the browser.

Ironaut doesn't encrypt what it keeps here, including unsent sets. **Anyone with access to the browser's storage can read them**, so think about that before using Ironaut on a shared device.

## Connected agents

An agent can use your data only once you [connect it](../README.md#sparkles-what-it-does-today), in **Settings** under **Connections**. **What it reads goes to the company that runs it**, such as Anthropic for Claude, OpenAI for ChatGPT or Google for Gemini. That company's privacy terms then apply to it.

With **Read only** or **Read and propose**, it can read:

- Your active setup, including any names, messages and exercise notes in it
- Your logged workouts, with every set
- The names of your equipment
- The built-in exercises and the ones you added
- How a proposed setup change would have altered your targets over your last 10 workouts

It can't read your username, email or password, or anyone else's data.

With **Read and propose**, it can also:

- **Add exercises and finished workouts, without your approval.** They're saved straight away, and it can't change or remove them afterwards. You can rename or hide an exercise, and correct or remove a workout's sets in **History**
- **Propose setup changes.** These do nothing until you accept them

It can never approve a setup change.

**Disconnect** an app, or **Revoke** a key, to stop it. That can't take back what it has already read. Signing out doesn't disconnect anything, but changing or resetting your password does.

## What can leave the server

- **What a [connected agent](#connected-agents) reads**
- **A request for an app's details.** When someone opens or answers the page to approve Claude, ChatGPT or Gemini, your server may fetch the details that app publishes, from `claude.ai`, `chatgpt.com` or `accountlinking.google.com`. The request holds none of your training data, but the site sees your server's address. This is the only request the app itself makes to another service
- **An exported setup.** Press **Export setup** and you get a file with your setup and the custom exercises it uses. It leaves out your history, weights and equipment, but any names, messages and exercise notes in your setup are in it. Notes can be personal, such as one about an injury, so read them before you share the file. Where it goes is up to you
- **An invite link**, which you send yourself
- **A certificate request.** With the Let's Encrypt setup, Caddy asks a certificate authority for a certificate for your domain. Domains with certificates are listed publicly
- **Copies of backups**, if you [set that up](guide/backups.md#copy-backups-off-the-server)

Installing and upgrading download code and images to the server, from sites such as GitHub, Docker Hub and the npm registry. Those sites see your server's address.

## What Cloudflare can see

With a [Cloudflare Tunnel](guide/install.md#cloudflare-tunnel), or your domain proxied through Cloudflare, Cloudflare decrypts the traffic on the way through. It **can read all of it**: passwords and codes, your sign-in cookie, your training, invite links, agents' keys and tokens, and what agents read and add. Any other proxy, CDN or tunnel service you put in front can see the same.
