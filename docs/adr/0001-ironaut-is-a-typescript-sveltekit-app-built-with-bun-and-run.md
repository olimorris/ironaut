---
date: 2026-12-31
topics: ["stack"]
paths: ["package.json", "vite.config.ts", "tsconfig.json"]
---

# Ironaut is a TypeScript SvelteKit app, built with Bun and run on Node

## Context

Ironaut is a self-hosted strength training app. The [v1 spec](../spec/ironaut-v1.md) assumes the same stack as Macronaut, an earlier app, and Ironaut copies and adapts its foundations. Every later piece of work builds on the choice of language, framework and tooling.

## Decision

- The app is written in TypeScript with `strict` on
- It's a SvelteKit app using `@sveltejs/adapter-node`, so it can run as one Node server in a single container
- Bun installs packages and runs scripts. `packageManager` in `package.json` pins its version
- Node runs the built app (`node build`)
- Tools start at the same versions as Macronaut's

## Alternatives rejected

- **Another language or framework**: a stack unlike Macronaut's would mean Macronaut's foundations couldn't be reused. Workouts also work offline, so much of the app runs in the browser, and one language lets the browser and server share the rule engine
- **npm, pnpm or Yarn for packages and scripts**, and **running the app on Bun**: Ironaut follows Macronaut here. Macronaut's own reason isn't recorded
- **TypeScript 7**: `typescript-eslint` only supports TypeScript below 6.1, so the app stays on 6.0 for now

## Consequences

- Contributors need both Bun and Node installed
- Code that runs in the app must work on Node, so it can't rely on Bun-only APIs
- Moving to TypeScript 7 waits for `typescript-eslint` to support it
