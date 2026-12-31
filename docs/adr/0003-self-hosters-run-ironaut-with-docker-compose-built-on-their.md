---
date: 2026-12-31
topics: ["deployment"]
paths: ["Dockerfile", ".dockerignore", "compose*.yaml", "Caddyfile", "docker/**", ".env.example"]
---

# Self-hosters run Ironaut with Docker Compose, built on their server, behind an optional Caddy, on port 4766

## Context

People run Ironaut on their own server, and it needs HTTPS. Some already have a proxy, which may be in another container, or use a Cloudflare Tunnel. Some also run Macronaut, on the same server. This record adapts Macronaut's ADRs 0004, 0007 and 0012, whose files Ironaut copies.

## Decision

- One app container runs `node build` as a non-root user. The database is on a volume
- `docker compose up` builds the image from the cloned repo. No image is published yet
- `compose.yaml` runs the app behind Caddy, which gets a certificate for `DOMAIN` in `.env`. The app's port isn't published
- Caddy is optional, and `COMPOSE_FILE` in `.env` leaves it out without editing a tracked file:
  - `compose.no-caddy.yaml` publishes the app on loopback only
  - `compose.proxy-network.yaml` joins the app, as `ironaut`, to the existing network named in `PROXY_NETWORK`. No port is published, and Compose never creates or removes that network
- The app listens on 4766 in its container ("IRON" on a phone keypad). `PUBLISHED_PORT` changes only the port published on the server
- Proxy headers are trusted only when the self-hoster sets `ADDRESS_HEADER`, including behind the bundled Caddy
- CI's `image` job runs `docker/smoke-test.sh`, which builds the image, starts it and checks `/health` through each compose file

## Alternatives rejected

- **Macronaut's port, 6227**: the two apps couldn't both use their defaults on one server
- **3000, the adapter's default**: too many other apps use it
- **Trusting proxy headers by default**: whoever can reach the app without the proxy could fake their address
- **Caddy always on**: it would get in the way of a Cloudflare Tunnel or a proxy the person already runs
- **Publishing the port on every address for a proxy in a container**: it would open the app to anyone who can reach the server, without HTTPS
- **Compose creating the proxy's network**: a mistyped name would make a new, empty network and the proxy would fail with no clear reason
- **Publishing release images**: left for later work

## Consequences

- Upgrading is `git pull` then `docker compose up -d --build`
- The server has to be able to build the app
- The bundled Caddy needs ports 80 and 443, so on a server where something else holds them, such as Macronaut's Caddy, Ironaut has to use one of the other compose files
- Every container on a shared proxy network can reach the app directly and fake a proxy header
- `bun run start` from source still listens on 3000 unless `PORT` is set
- Macronaut's Cloudflare Origin Certificate compose file wasn't copied
