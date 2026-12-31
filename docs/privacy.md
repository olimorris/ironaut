# Privacy

Ironaut runs on a server that you, or someone you trust, control. This page says what it stores, where, and what can leave that server.

Ironaut sends no usage statistics, no crash reports and no email. The app makes no requests to other services, and nothing goes to the people who wrote it.

## Who can see what

- **You** see your own setup, history, equipment and added exercises
- **The admin** also sees each person's username and when they joined, and can remove them. The app shows the admin nobody else's training
- **Whoever runs the server** can read everything. The database and backups aren't encrypted

## What's stored on the server

It's all in one SQLite database file. With Docker it's on a volume called `data`.

- **Your account:** username, email if you gave one, a hash of your password, whether you're the admin, when you joined and your weight unit
- **Workouts:** each one's date, start time and day in your setup, and each set's exercise, equipment, weight, reps, whether it was a warm-up or reached failure, and when it was done. The app can't record workouts yet, but its API can already store them
- **Edits to sets:** every earlier version of an edited set is kept, and a set you remove is hidden, not deleted
- **Your setup:** every version of it, and every proposed change, including rejected ones
- **Equipment:** names, types and weights. Removed equipment is kept, for your history
- **Added exercises:** names, equipment types and muscles
- **Signing in:** which devices are signed in or have signed in before, and counts of wrong guesses. Devices, and the usernames and addresses that guesses are counted against, are stored as hashes
- **Two-factor sign-in:** the key your authenticator app uses, **unencrypted**, and hashes of your unused recovery codes
- **Invites:** a hash of each link, and when it was made, expires, and was used or cancelled. Not who used it

The server's log, which `docker compose logs app` shows, has the setup code before the first account exists, backup messages and errors. Errors can include details of what went wrong. Ironaut keeps no log of requests. The bundled Caddy keeps no access log, though its error messages can include a visitor's address.

## Backups

- A full copy of the database is saved every night, and the last 14 are kept
- Another is saved before an upgrade changes how the database is laid out. These are kept until you delete them
- They're on your server: on a Docker volume called `backups`, or in the folder in `BACKUPS_PATH`. From source, they're in `backups/` next to the database
- They aren't encrypted, and hold everything above for everyone

## Removing someone

Removing a person deletes their account and all their data from the database. Backups taken before still hold it: nightly ones until 14 newer ones replace them, and pre-upgrade ones until you delete them.

## What's stored on your phone or computer

- **Cookies** that keep you signed in, hold a sign-in that's waiting for a two-factor code, and remember that this device has signed in before (up to 400 days, even after signing out)
- **Your Light or Dark choice**

## What can leave the server

- **An exported setup.** Press **Export setup** and you get a file with your setup and the custom exercises it uses. It leaves out your history, weights and equipment, but any names or messages in your setup are in it. Where it goes is up to you
- **An invite link**, which you send yourself
- **A certificate request.** With the Let's Encrypt setup, Caddy asks a certificate authority for a certificate for your domain. Domains with certificates are listed publicly
- **Copies of backups**, if you [set that up](guide/backups.md#copy-backups-off-the-server)

Installing and upgrading download code and images to the server, from sites such as GitHub, Docker Hub and the npm registry. Those sites see your server's address.

Agent access is planned. Once an agent can connect, what it reads will go to the company that runs it.

## What Cloudflare can see

With a [Cloudflare Tunnel](guide/install.md#cloudflare-tunnel), or your domain proxied through Cloudflare, Cloudflare decrypts the traffic on the way through. It **can read all of it**: passwords and codes, your sign-in cookie, your training and invite links. Any other proxy, CDN or tunnel service you put in front can see the same.
