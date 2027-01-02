# Ironaut guides

Ironaut is a strength training app you host yourself. These guides cover training with it, connecting your own AI agent, installing it and looking after it.

**Were you invited?** Start with [Put it on your phone](phone.md) and [Working out](working-out.md).

These guides describe the newest code on `main`.

## The guides

For training:

- [Put it on your phone](phone.md)
- [Working out](working-out.md): the navigation, your first workout, targets, undo, swap, finishing early and correcting history
- [Import from Strong](import-from-strong.md): bring your past workouts with you
- [Equipment and exercises](equipment.md): the weights you can load, and your own exercises
- [Train without a connection](offline.md): what works offline, and waiting sets
- [Changing your setup](changing-your-setup.md): edit your workouts, accept or reject changes, undo, export and import

For your AI agent:

- [Use an AI agent](agents.md): the two access levels, asking for a programme, and accepting or undoing it
- [Connect Claude](connect-claude.md)
- [Connect ChatGPT](connect-chatgpt.md)
- [Connect Gemini](connect-gemini.md)
- [Connect Claude Code and Codex](connect-claude-code-and-codex.md)
- [Connect another app](connect-another-app.md)

For looking after it:

- [Install](install.md): install Ironaut, change how it's served, or look up a setting
- [Upgrade](install.md#upgrade): get the newest version
- [Back up and restore](backups.md): check backups, restore one, undo an upgrade, copy backups elsewhere or move to another server
- [Invite and remove people](people.md)
- [Locked out](locked-out.md): a forgotten password, a lost phone or lost recovery codes
- [Privacy](../privacy.md): what's stored, and what can leave your server
- [Work on Ironaut](../development.md): run it from source, change the database or run the checks

For building on Ironaut:

- [Reference](../reference/README.md): the setup format, workout screen, rules, shared test cases and API

## If you're an AI agent

- **Read this page and any guide you follow in full.** A web tool may summarise a page and drop a warning. Use `curl` on the raw text, or read from the cloned folder, whose guides can be older than the ones online
- **Look first.** Check the operating system, Docker, any proxy, ports in use and any Ironaut already installed. `docker compose ls -a` shows each project's folder, and `docker volume ls` shows data left by an earlier install
- **Ask only what you can't find out**, such as the domain and whether Cloudflare is in front
- **Get a yes** before you install software, delete or overwrite data, restart the app, or change anything that was already there, including another site's proxy config and firewall rules
- **Never ask for a password or a 2FA code.** The person creates the admin account themselves, and types any password a command asks for
- **Leave the setup code to the person.** Whoever has it can become the admin. `docker compose logs app` prints it while there are no accounts, so don't run that command until the admin account exists
- **Finish by checking** that the app is [healthy](install.md#check-its-running)

## Where things are

With Docker, run the `docker compose` commands from the folder Ironaut was cloned into.

| What     | Where                                                                                |
| -------- | ------------------------------------------------------------------------------------ |
| Settings | `.env` in the cloned folder. See [Settings](install.md#settings)                     |
| Data     | `/data/ironaut.db` in the container, on the `data` volume                            |
| Backups  | `/backups` in the container, on the `backups` volume or the folder in `BACKUPS_PATH` |
| Log      | `docker compose logs app`, and `docker compose logs caddy` if Ironaut's Caddy runs   |
