# Locked out

There's no "forgot password" link, because Ironaut sends no email. Whoever runs the server can get you back in, the admin included.

Run the commands below in the folder Ironaut was cloned into, while it's running. Give each the person's email or username.

## Change your password

If you know your password, change it yourself:

1. In **Settings**, press **Change password**
2. Enter your current password and a new one of at least 15 characters
3. Press **Change password**

The device you're using stays signed in, and every other device is signed out. Two-factor sign-in stays on.

Every connected app is disconnected, every app you added is removed and every key is revoked. Set up the ones you still want again, in **Settings** under **Connections**.

## Forgotten password

```sh
docker compose exec app node scripts/reset-password.ts ann
```

It asks for the new password twice, and doesn't show what you type. Run it yourself, so that the password never passes through an AI agent.

The person is signed out on every device, and any wait after too many wrong passwords for their account is cleared. Two-factor sign-in stays on.

Their connected apps are disconnected, the apps they added are removed and their keys are revoked. They have to set up the ones they still want again, in **Settings** under **Connections**.

If you've forgotten the username too, this lists them all:

```sh
docker compose exec app node -e "console.log(new (require('better-sqlite3'))('/data/ironaut.db').prepare('select username from users').pluck().all().join('\n'))"
```

## Too many wrong guesses

After a few wrong passwords or codes, Ironaut makes you wait: 30 seconds at first, doubling up to 15 minutes. Waiting is enough.

## Turn on two-factor sign-in

1. In **Settings**, press **Two-factor sign-in**
2. Enter your password and press **Set up**
3. Scan the QR code with an authenticator app, enter the six digits it shows and press **Turn on**
4. Save the recovery codes. They're only shown once

## Lost a phone that was signed in

It stays signed in. On another device, in **Settings**, press **Sign out of all devices**, then sign in again. If the phone also had your authenticator app, start with a recovery code.

## Lost the phone with your authenticator app

Sign in with your password, then press **Use a recovery code** and enter one of the codes you saved. Each works once.

Then move two-factor sign-in to your new phone:

1. In **Settings**, press **Two-factor sign-in**, then **Turn it off**
2. Enter your password, press **Use a recovery code**, enter another code and press **Turn off**
3. [Turn it on again](#turn-on-two-factor-sign-in) with your new phone

## Lost your recovery codes

If you still have your authenticator app:

1. In **Settings**, press **Two-factor sign-in**, then **Make new recovery codes**
2. Enter your password and a code from the app, then press **Make new codes**
3. Save the new codes. The old ones stop working

## Lost both

Whoever runs the server can turn two-factor sign-in off for you:

```sh
docker compose exec app node scripts/turn-off-2fa.ts ann
```

It deletes the authenticator key and recovery codes, so you sign in with your password alone. Devices that are signed in stay signed in. Make sure it's really them asking.

## Running from source

Use the same `DATABASE_PATH` as the server, from the root of the repo:

```sh
DATABASE_PATH=ironaut.db node scripts/reset-password.ts ann
DATABASE_PATH=ironaut.db node scripts/turn-off-2fa.ts ann
```
