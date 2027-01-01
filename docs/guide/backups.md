# Back up and restore Ironaut

Ironaut backs up its database without any setup:

- **Every night at 03:00** it saves a full copy and keeps the last 14, named `nightly-<date>T<time>Z.db`
- **Before an upgrade that changes how the database is laid out** it saves `pre-upgrade-<date>T<time>Z.db`. If that copy fails, the upgrade doesn't run and the app stops. These are kept until you delete them

The times in the names are UTC. Every copy is checked before it gets its name.

Backups hold everyone's training history and sign-in data, and Ironaut doesn't encrypt them. By default they're on the same server as the database, so [copy them off it](#copy-backups-off-the-server) too. They hold only the database, so [keep your settings](#keep-your-settings-too) as well.

Run the `docker compose` commands below from the folder you cloned Ironaut into.

## Check they're working

List the backups:

```sh
docker compose exec app ls -l /backups
```

A new install has none until the first 03:00. `next-nightly-due.txt` is how the app knows if it missed a night, so leave it there.

A backup that fails, or is missed because the app wasn't running, puts an error in the log:

```sh
docker compose logs app | grep -i backup
```

A missed backup is reported when the app next starts, and isn't made up. The log starts again when an upgrade replaces the container, so check the dates in the list of backups too.

To delete a pre-upgrade backup you no longer need:

```sh
docker compose exec app rm /backups/pre-upgrade-2026-12-31T101500Z.db
```

## Change the time zone

03:00 is in UTC unless you set your time zone in `.env`:

```sh
TZ=Europe/London
```

Then run `docker compose up -d`.

## Keep backups in another folder

By default backups are on their own Docker volume. To put them in a folder on the server instead, such as one on a second disk:

1. Make the folder. The app runs as user 1000, so that user has to own it:

   ```sh
   sudo install -d -o 1000 -g 1000 -m 700 /srv/ironaut-backups
   ```

   With rootless Docker, user 1000 in the container is a different user on the server, so give the folder to that one.

2. Copy over the backups you already have:

   ```sh
   docker compose exec -T app tar -C /backups -cf - . | sudo tar -C /srv/ironaut-backups --no-overwrite-dir -xf -
   ```

   `--no-overwrite-dir` keeps the permissions from step 1, so other users on the server can't read the backups

3. In `.env`, set the full path:

   ```sh
   BACKUPS_PATH=/srv/ironaut-backups
   ```

4. Run `docker compose up -d`
5. Run `docker compose logs app`. If the app can't write to the folder, it says so when it starts

## Restore a backup

This replaces everything in the database with what's in the backup. Anything recorded since then is lost.

**An older backup also undoes security changes made since it.** Old passwords work again, signed-out devices and removed people come back, two-factor sign-in goes back to how it was, used recovery codes work again, and so do cancelled or used invite links that haven't expired. Disconnected apps, removed added apps and revoked keys can come back too. Once you've restored:

- [Remove](people.md#remove-someone) anyone you'd removed, again
- On the People page, cancel any invite links you don't want used
- For anyone who'd changed their password, or had a device that shouldn't get back in, [set a new password](locked-out.md#forgotten-password), which signs them out everywhere
- Ask each person to open **Connections** in **Settings** and end any apps and keys they don't want, with **Disconnect**, **Remove** or **Revoke**. You can only do this for your own. [Setting a new password](locked-out.md#forgotten-password) for someone ends all of theirs, including ones they want to keep

1. Stop the app:

   ```sh
   docker compose stop app
   ```

2. List the backups and pick one:

   ```sh
   docker compose run --rm --no-deps app ls -l /backups
   ```

3. Keep a copy of the current database, in case you picked the wrong backup:

   ```sh
   docker compose run --rm --no-deps app sh -c 'cd /data && mkdir before-restore && { cp ironaut.db* before-restore/ || { rm -r before-restore; exit 1; }; }'
   ```

   If it says `ironaut.db*` doesn't exist, there's no database to copy and you can carry on. If it says `File exists`, there's already a copy:

   - If you're trying a second backup, that copy is your original database, so keep it and carry on
   - If it's left from an earlier restore, delete it with `docker compose run --rm --no-deps app rm -r /data/before-restore`, then run this step again

   After any other error, stop and fix it first.

4. Put the backup in place. Change the name on the first line to the one you picked:

   ```sh
   BACKUP=nightly-2026-12-31T030000Z.db
   docker compose run --rm --no-deps app sh -c "cp /backups/$BACKUP /data/restoring.db && rm -f /data/ironaut.db-wal /data/ironaut.db-shm /data/ironaut.db-journal && mv /data/restoring.db /data/ironaut.db"
   ```

   This also removes any files SQLite left next to the old database, which it could otherwise apply to the restored one and damage it.

5. Start the app, then [check it's running](install.md#check-its-running):

   ```sh
   docker compose up -d
   ```

6. Open Ironaut and check your data is there. If you picked the wrong backup, start again from step 1 with another, or [put the original database back](#put-the-original-database-back). Once you're happy, delete the copy from step 3:

   ```sh
   docker compose exec app rm -rf /data/before-restore
   ```

### Put the original database back

This swaps the restored database for the copy from step 3. Anything recorded since the restore is lost.

```sh
docker compose stop app
docker compose run --rm --no-deps app sh -c 'cd /data && test -f before-restore/ironaut.db && rm -f ironaut.db-wal ironaut.db-shm ironaut.db-journal && cp before-restore/ironaut.db* .'
docker compose up -d
```

Check your data is there, then delete the copy as in step 6.

## Undo an upgrade

Going back to older code doesn't undo the changes an upgrade made to the database. If the upgrade saved a `pre-upgrade` backup, you also have to restore it.

An upgrade can also change the format of people's setups without saving a backup, and the older code can't read the new format. Everyone's earlier setups are kept, so they can go back to one.

1. Find the commit you were on:

   ```sh
   git reflog --date=iso
   ```

   Find the `pull` line from when you upgraded. The line below it starts with the commit you were on before

2. Do steps 1 to 4 of [Restore a backup](#restore-a-backup), and pick the `pre-upgrade` backup from that upgrade. If the upgrade didn't make one, only do step 1
3. Go back to the old code, build it and start it:

   ```sh
   git checkout <commit>
   docker compose up -d --build
   ```

4. Open Ironaut and check your data is there. If you didn't restore a backup and the older code can't read someone's setup, they can open the **Setup** page and press **Restore** on the newest one under **Earlier versions** from before the upgrade. If that doesn't work, [restore a nightly backup](#restore-a-backup) from before the upgrade, which loses anything recorded since

5. If you restored a backup, delete the copy as in step 6 of [Restore a backup](#restore-a-backup)

When you're ready to upgrade again, run `git checkout main`, then [upgrade](install.md#upgrade).

## Keep your settings too

Keep your own copy of `.env`, and of any compose file you made. Encrypt it if it holds anything private.

## Copy backups off the server

This example encrypts the backups with [age](https://github.com/FiloSottile/age) and sends them over SSH to another machine, `nas.local`, every night. You need `age` on the server and on your own computer, and an SSH key that lets the server sign in to `nas.local` without a password.

1. On your own computer, not the server, make a key:

   ```sh
   age-keygen -o ironaut-key.txt
   ```

   It prints a public key starting with `age1`. Keep `ironaut-key.txt` somewhere safe, such as your password manager. Without it you can't open the copies

2. On `nas.local`, make a folder for them in your home folder:

   ```sh
   mkdir -p ~/ironaut-backups
   ```

3. On the server, save this as `~/copy-backups.sh`, with your own public key, SSH address and Ironaut folder:

   ```sh
   #!/bin/bash
   set -euo pipefail
   cd ~/ironaut
   copy=$(mktemp ~/ironaut-copy.XXXXXX)
   trap 'rm -f "$copy"' EXIT
   docker compose exec -T app tar -C /backups -cf - . |
     age -r age1yourpublickey > "$copy"
   ssh you@nas.local "cat > ironaut-backups/partial.tar.age" < "$copy"
   ssh you@nas.local "mv ironaut-backups/partial.tar.age ironaut-backups/$(date +%a).tar.age"
   ```

   Each copy holds all the backups, and is named after the day of the week, so there are seven

4. Run it once and check that a file turns up on `nas.local`:

   ```sh
   bash ~/copy-backups.sh
   ```

5. Run `crontab -e` and add this line, which runs it at 04:30 every day in the server's time zone. If that's not the app's `TZ`, pick a time after the app's 03:00 backup:

   ```
   30 4 * * * bash $HOME/copy-backups.sh
   ```

Ironaut doesn't know about these copies, so it can't tell you if they stop. Now and then, check their dates and sizes:

```sh
ssh you@nas.local ls -l ironaut-backups
```

### Restore from one of these copies

1. On your own computer, fetch a copy and open it:

   ```sh
   scp you@nas.local:ironaut-backups/Sat.tar.age .
   mkdir restored
   age -d -i ironaut-key.txt Sat.tar.age | tar -C restored -xf -
   ```

2. If this is a new server, set it up first:

   - Do step 1 of [Move to another server](#move-to-another-server)
   - Put [your saved settings](#keep-your-settings-too) in the Ironaut folder: `.env`, and any compose file you made. If you don't have them, fill in `.env` again as for [a new install](install.md#get-it), but don't start the app
   - Do steps 5 to 7 of [Move to another server](#move-to-another-server)

3. From your own computer, send the backup you want to the Ironaut folder on the server:

   ```sh
   scp restored/nightly-2026-12-31T030000Z.db you@your-server:ironaut/
   ```

4. On the server, in the Ironaut folder, put it with the other backups:

   ```sh
   BACKUP=nightly-2026-12-31T030000Z.db
   docker compose run --rm --no-deps -T app sh -c "cat > /backups/$BACKUP" < $BACKUP
   rm $BACKUP
   ```

5. Follow [Restore a backup](#restore-a-backup)
6. Delete the unencrypted `restored` folder from your computer
7. On a new server, set up [the off-site script](#copy-backups-off-the-server) again

## Move to another server

The new server has to run the same code as the old one, or newer. A fresh clone is the newest. If the old server is gone, [restore from an off-site copy](#restore-from-one-of-these-copies) instead.

1. On the new server, [get the code](install.md#get-it). Don't start the app or create an admin account, because the restore replaces the whole database, accounts included

2. On the old server, stop the app, so nothing more is recorded. Then make a fresh copy of the database in the Ironaut folder:

   ```sh
   docker compose stop app
   rm -f move.db
   docker compose run --rm --no-deps app rm -f /backups/move.db &&
     docker compose run --rm --no-deps app node -e "new (require('better-sqlite3'))('/data/ironaut.db').exec(\"VACUUM INTO '/backups/move.db'\")" &&
     (umask 077; docker compose run --rm --no-deps -T app cat /backups/move.db > move.db) ||
     { rm -f move.db; echo "The copy failed. Don't go on until these commands work."; }
   ```

3. Still on the old server, run `crontab -e` and remove the line for [the off-site script](#copy-backups-off-the-server), if you added it, so it can't write over your good copies

4. Copy `move.db` and [your settings](#keep-your-settings-too) into the Ironaut folder on the new server:

   ```sh
   scp -p move.db .env you@new-server:ironaut/
   ```

   Then delete `move.db` from the old server with `rm move.db`

5. On the new server, set up what your settings expect:

   - With `BACKUPS_PATH`, make the folder as in [Keep backups in another folder](#keep-backups-in-another-folder)
   - With `PROXY_NETWORK`, the network has to exist, with your proxy on it
   - With your own proxy or a tunnel, set it up as for [a new install](install.md#get-it)

6. Build the app:

   ```sh
   docker compose build app
   ```

7. Point your DNS, tunnel or proxy at the new server

8. Do step 4 of [Restore from one of these copies](#restore-from-one-of-these-copies), with `BACKUP=move.db`

9. Follow [Restore a backup](#restore-a-backup) and pick `move.db`. There's no database on the new server yet, so step 3 says there's nothing to copy and you can carry on. This copy is current, so there are no security changes to redo

10. Once you're happy, delete the copy, and set up [the off-site script](#copy-backups-off-the-server) again if you used it:

    ```sh
    docker compose exec app rm /backups/move.db
    ```

The older backups don't move with these steps, so keep the old server until you no longer need them.
