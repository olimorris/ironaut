# Ironaut

Ironaut is a strength training app that you host yourself, for you and a few people you invite. Your own AI agent can reshape how you train, by proposing changes to one setup file, which you approve.

It's early, and there are no numbered releases yet. What's [planned](#world_map-planned) is listed below.

## :compass: Principles

Ironaut is [malleable software](https://www.inkandswitch.com/essay/malleable-software/): people can reshape it to fit how they train, without forking it. These principles from the [v1 spec](docs/spec/ironaut-v1.md) guide it:

1. **Good defaults.** The app works well without an agent.
2. **Config only.** Agents change a documented file and never edit the app's code.
3. **The agent writes the rules and the app runs them.** Workouts need neither AI nor a connection.
4. **You approve every change to your setup.** You can preview an agent's change before you accept it, and undo any change later.
5. **Your setup is yours.** It's readable, can be exported and is kept when Ironaut updates.

## :sparkles: What it does today

- :busts_in_silhouette: Keeps a separate account, setup and history for each person you invite
- :clipboard: Starts you on a Push, Pull, Legs setup, shows it, and exports it as a file to share or imports one from another server
- :weight_lifting: Runs and logs your workouts, with warm-ups, timers and targets worked out from your history
- :pencil2: Lets you add, edit, reorder and remove workouts by hand, with undo
- :seedling: Lets you start an empty workout and add exercises as you go, then save it as a new workout, or update a workout with the changes you made while doing it
- :calendar: Shows your past workouts, where you can correct or remove sets
- :inbox_tray: [Imports your workouts from the Strong app](docs/guide/import-from-strong.md)
- :iphone: Installs to your phone's home screen, and lets you train without a connection once you've [opened it online](docs/guide/offline.md)
- :books: Lists the built-in exercises, and lets you add your own
- :mechanical_arm: Stores your equipment and the weights you can load, in kg or lb
- :robot: Connects your own AI agent through MCP, in **Settings** under **Connections**. Claude, ChatGPT, Gemini and other apps connect by signing in, which needs `ORIGIN` set in `.env` and a server they can reach over the internet. Agents such as Claude Code and Codex use a key
- :mag_right: Lets a connected agent read your setup, workouts, exercises and equipment names. With **Read and propose**, it can also add exercises and finished workouts, which are saved without your approval, and propose setup changes, which do nothing until you accept them
- :leftwards_arrow_with_hook: Shows what a proposed setup change would do before you accept it, and lets you undo it or restore an earlier setup
- :lock: Has optional two-factor sign-in, and sends no usage statistics. The [privacy page](docs/privacy.md) says what can leave your server

## :world_map: Planned

Later: built-in AI chat, an iPhone app, Concept2 import and a gallery of shared setups.

## :package: Installation

You need a Linux server with Docker Engine 28 or later, the Compose plugin, git, a domain you control, and to be comfortable with a terminal. To [try it on your own computer](docs/guide/install.md#try-it-on-your-own-computer) first, you only need Docker with Compose, and git.

Follow the [install guide](docs/guide/install.md), or give this to your AI agent, such as Claude Code or Codex:

```text
Read https://raw.githubusercontent.com/olimorris/ironaut/main/docs/guide/README.md and help me with Ironaut. Ask me what I want to do, and show me each command before you run it.
```

## :books: Guides

- [Guide index](docs/guide/README.md)
- [Install and upgrade](docs/guide/install.md)
- [Back up, restore and move](docs/guide/backups.md)
- [Invite and remove people](docs/guide/people.md)
- [Locked out](docs/guide/locked-out.md): a forgotten password, a lost phone or lost recovery codes
- [Privacy](docs/privacy.md)
- [Work on Ironaut](docs/development.md)

## :mag: How it works

Ironaut is one SvelteKit app, written in TypeScript, built with Bun, and run on Node. Docker Compose builds and runs it on your server. Caddy gets the certificate and serves the app over HTTPS, or you can use a Cloudflare Tunnel or your own proxy. Everything is in one SQLite database, and the app saves a full copy every night.

If you run the app from source instead of with Docker, set `BODY_SIZE_LIMIT=2M` when you start it. The server's default of 512 KB would refuse setup files that the app accepts, up to 1 MB, and some [Strong imports](docs/guide/import-from-strong.md). The Docker image sets it for you.

## :scroll: Licence

[MIT](LICENSE)
