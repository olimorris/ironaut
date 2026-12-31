# Ironaut

Ironaut is a self-hosted strength training app that your own AI agent can reshape. It's early: so far there's only an empty app. The [v1 spec](docs/spec/ironaut-v1.md) says where it's going.

## Development

You need [Node](https://nodejs.org) 24.7 or later and [Bun](https://bun.sh) (the version in `packageManager` in `package.json`).

```sh
bun install
bun run dev
```

Then open the address it prints, usually <http://localhost:5173>.

Before opening a pull request, run what CI runs:

```sh
bun run check
bun run lint
python3 docs/adr/adr.py check
bun run test
bun run build
```

## Licence

[MIT](LICENSE)
