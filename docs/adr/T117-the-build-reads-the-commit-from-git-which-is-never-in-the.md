---
date: 2027-01-01
topics: ["deployment"]
paths: ["Dockerfile", ".dockerignore", "vite.config.ts"]
---

# The build reads the commit from .git, which is never in the final image

## Context

People who host Ironaut want to see which version and commit their server runs. They update with `git pull` then `docker compose up -d --build`, and nothing else (ADR 0007), so the build has to find the commit by itself. The `node:24-slim` base has no `git`, and a zip download has no `.git`. Ironaut has no releases yet. This adapts Macronaut's ADR 0050.

## Decision

- `vite.config.ts` reads the commit's hash with `git`, from this folder's `.git` only, and puts it in the built files with the version from `package.json`
- `.git` is in the Docker build context. Only the build stage gets it, and installs `git` to read it. It is never copied into the final image, which `docker/smoke-test.sh` checks
- A build that can't read a commit still succeeds, and shows no hash. That covers a zip download, and a Docker build in a git worktree, whose `.git` points outside the folder
- The version and its release link are hidden while the version is `0.0.0`, as there's no release to link to

## Alternatives rejected

- **A build argument**: someone would have to set it on each update, in the command or in `.env`
- **Reading the files in `.git` without `git`**: a clone keeps its commits packed, and reading those means writing part of git ourselves
- **`COPY .git` on its own in the Dockerfile**: the build would fail where there's no `.git`

## Consequences

- The build context is bigger by the repo's history
- A change to anything in `.git` makes the next Docker build run the app's build again
- The final image must go on copying only what it names. A `COPY . .` there would ship the repo's history
