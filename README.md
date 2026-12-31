# Ironaut

Ironaut is a strength training app that you host yourself, for you and a few people you invite. It's being built so that your own AI agent can reshape how you train, by editing one setup file that you approve.

It's early. You can't record a workout in the app yet, and no agent can connect to it. What's [planned](#world_map-planned) is listed below.

## :compass: Principles

Ironaut is [malleable software](https://www.inkandswitch.com/essay/malleable-software/): people can reshape it to fit how they train, without forking it. These principles from the [v1 spec](docs/spec/ironaut-v1.md) say what it's being built to be:

1. **Good defaults.** The app works well without an agent.
2. **Config only.** Agents change a documented file and never edit the app's code.
3. **The agent writes the rules and the app runs them.** Workouts need neither AI nor a connection.
4. **You approve every change.** You can preview it first and undo it later.
5. **Your setup is yours.** It's readable, can be exported and is kept when Ironaut updates.

## :sparkles: What it does today

- :busts_in_silhouette: Keeps a separate account, setup and history for each person you invite
- :clipboard: Starts you on a Push, Pull, Legs setup, shows it, and exports it as a file to share or imports one from another server
- :books: Lists the built-in exercises, and lets you add your own
- :mechanical_arm: Stores your equipment and the weights you can load, in kg or lb
- :lock: Has optional two-factor sign-in, and sends no usage statistics. The [privacy page](docs/privacy.md) says what can leave your server

## :world_map: Planned

For version 1:

- Logging workouts, with warm-ups, timers and targets for next time
- Workouts without a connection
- Connecting your own AI agent through MCP, to propose changes to your setup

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

If you run the app from source instead of with Docker, set `BODY_SIZE_LIMIT=2M` when you start it. The server's default of 512 KB would refuse setup files that the app accepts, up to 1 MB. The Docker image sets it for you.

## :scroll: Licence

[MIT](LICENSE)
