# Install Ironaut

Ironaut runs on your own Linux server with Docker. You clone the repo, and Docker builds the app from it. There's no published image to download yet. You can also [try it on your own computer](#try-it-on-your-own-computer) first.

See [what it does today](../../README.md#sparkles-what-it-does-today).

## Before you start

- A Linux server with enough memory and disk for Docker to build the app
- [Docker Engine](https://docs.docker.com/engine/install/) 28 or later, with the Compose plugin. Older versions can let other machines on the same network reach a port that's meant to be local
- git
- A domain you control

To try it on your own computer, you only need Docker with Compose, and git.

## Get it

```sh
git clone https://github.com/olimorris/ironaut.git
cd ironaut
cp .env.example .env
```

If Ironaut is already there, keep its `.env`: don't copy over it.

Then pick one of these and follow it:

| Setup                                                 | Use it when                                              |
| ----------------------------------------------------- | -------------------------------------------------------- |
| [Caddy with Let's Encrypt](#caddy-with-lets-encrypt)  | Ports 80 and 443 on your server are open to the internet |
| [Cloudflare Tunnel](#cloudflare-tunnel)               | You don't want to open any ports                         |
| [Your own proxy](#your-own-proxy)                     | You already run nginx or another proxy on the server     |
| [Your own proxy in Docker](#your-own-proxy-in-docker) | You already run Caddy or another proxy in a container    |
| [On your own computer](#try-it-on-your-own-computer)  | You want to try it, without a domain                     |

Ironaut uses port 4766, so it can share a server with Macronaut. Only one Caddy can have ports 80 and 443, so if Macronaut's has them, use [your own proxy in Docker](#your-own-proxy-in-docker).

Each setup with a domain sets `ORIGIN`, the address people open. Use your own domain in place of `ironaut.example.com`. `ORIGIN` has to match the address people open exactly, or every form is refused.

To switch from one setup to another later, run `docker compose down` before you edit `.env`. Your data stays.

## Caddy with Let's Encrypt

1. Point your domain's DNS at the server
2. Open ports 80 and 443 to it
3. In `.env`, set:

   ```sh
   DOMAIN=ironaut.example.com
   ORIGIN=https://ironaut.example.com
   ADDRESS_HEADER=x-forwarded-for
   ```

4. Run `docker compose up -d --build`
5. Open `https://ironaut.example.com`, then [create the admin account](#create-the-admin-account)

Caddy gets the certificate and renews it. If the page doesn't load, `docker compose logs caddy` says why.

`ADDRESS_HEADER` tells the app to take the visitor's address from Caddy. Without it, every visitor looks like Caddy, so one person's wrong passwords can make everyone wait. It's safe here because the app's port isn't published, so Caddy is the only way in.

If you use Cloudflare for DNS, leave the record on "DNS only".

## Cloudflare Tunnel

Cloudflare sits in front of your server and can [read all the traffic](../privacy.md#what-cloudflare-can-see).

1. In `.env`, set:

   ```sh
   COMPOSE_FILE=compose.yaml:compose.no-caddy.yaml
   ADDRESS_HEADER=cf-connecting-ip
   ORIGIN=https://ironaut.example.com
   ```

2. Run `docker compose up -d --build`. The app is now on `127.0.0.1:4766`, which only the server itself can reach. If something else uses that port, [change it](#change-the-port)
3. [Create a tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) and run `cloudflared` on the server itself, not in a container. The install command Cloudflare shows contains the tunnel's token, so run it yourself rather than giving it to an AI agent
4. Give the tunnel a public hostname, your domain, with the service `http://localhost:4766`
5. Open your domain, then [create the admin account](#create-the-admin-account)

Set `ADDRESS_HEADER` only when visitors can't reach the app except through the tunnel, because otherwise they can fake their address. You don't need `DOMAIN`.

## Your own proxy

This is for a proxy running directly on the server.

1. In `.env`, set:

   ```sh
   COMPOSE_FILE=compose.yaml:compose.no-caddy.yaml
   ADDRESS_HEADER=x-forwarded-for
   XFF_DEPTH=1
   ORIGIN=https://ironaut.example.com
   ```

2. Run `docker compose up -d --build`. The app is now on `127.0.0.1:4766`. If something else uses that port, [change it](#change-the-port)
3. Point your proxy at `http://127.0.0.1:4766`. It has to serve HTTPS, pass the `Host` header on and add the visitor's address to `X-Forwarded-For`. In nginx:

   ```nginx
   location / {
       proxy_pass http://127.0.0.1:4766;
       proxy_set_header Host $http_host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
   }
   ```

4. Open your domain, then [create the admin account](#create-the-admin-account)

`XFF_DEPTH` is the number of proxies a request goes through: 2 if there's a CDN or load balancer in front of yours. You don't need `DOMAIN`.

## Your own proxy in Docker

Ironaut joins your proxy's Docker network and answers there as `ironaut:4766`. Ironaut's own Caddy doesn't start, and no port is published on the server. The steps use Caddy.

1. Find your proxy's container name with `docker ps`, then list the networks it's on:

   ```sh
   docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}' <container>
   ```

   Use a network you or Compose created, such as `caddy_default`. Container names don't work on Docker's built-in `bridge` network. If that's the only one listed, run `docker network create proxy`, add your proxy to that network in its own setup and use `proxy` below

2. In `.env`, set:

   ```sh
   COMPOSE_FILE=compose.yaml:compose.proxy-network.yaml
   PROXY_NETWORK=caddy_default
   ADDRESS_HEADER=x-forwarded-for
   XFF_DEPTH=1
   ORIGIN=https://ironaut.example.com
   ```

3. Run `docker compose up -d --build`
4. Back up your Caddyfile, then add this to it, with your domain:

   ```
   ironaut.example.com {
       reverse_proxy ironaut:4766
   }
   ```

5. Check the Caddyfile:

   ```sh
   docker exec <container> caddy validate --config /etc/caddy/Caddyfile
   ```

   If it reports an error, fix that before you go on. Then reload Caddy:

   ```sh
   docker exec -w /etc/caddy <container> caddy reload
   ```

6. Open your domain, then [create the admin account](#create-the-admin-account)

A proxy other than Caddy has to do what [Your own proxy](#your-own-proxy) lists, pointed at `http://ironaut:4766`.

Every container on that network can reach Ironaut, and could fake a visitor's address, so share it only with containers you trust.

## Try it on your own computer

This runs Ironaut at `http://localhost:4766`, with no domain or certificate.

1. In `.env`, set:

   ```sh
   COMPOSE_FILE=compose.yaml:compose.no-caddy.yaml
   ORIGIN=http://localhost:4766
   ```

2. Run `docker compose up -d --build`
3. Open `http://localhost:4766`, then [create the admin account](#create-the-admin-account)

The address in your browser has to match `ORIGIN` exactly, or every form is refused. `http://127.0.0.1:4766` won't work. Other devices, including your phone, can't reach it. Use Chrome or Firefox, because Safari doesn't keep the sign-in cookie without HTTPS.

## Create the admin account

While there are no accounts, Ironaut prints a setup code in its log each time it starts. Whoever enters it becomes the admin.

1. In the folder you cloned into, run:

   ```sh
   docker compose logs app
   ```

   Look for:

   ```
   Ironaut has no accounts yet. Open it in a browser and enter this setup code:

       XXXXXX-XXXXXX-XXXXXX-XXXXXX
   ```

   If there's more than one, use the last. A restart makes a new code, and the old one stops working

2. Open your Ironaut address in a browser. It takes you to the setup page
3. Enter the code, a username and a password of at least 15 characters. The email is optional, and is only another way to sign in
4. Press **Create account**

Then, in **Settings**:

- Choose kg or lb under **Weight unit**
- Open **Equipment** and check the starting list against what your gym has
- Turn on [two-factor sign-in](locked-out.md#turn-on-two-factor-sign-in) if you want it
- [Invite people](people.md) under **People**

## Set `ORIGIN` on a server that's already running

Without `ORIGIN`, apps that sign in, such as Claude, ChatGPT and Gemini, can't connect. To add it:

1. In `.env`, set the address people open, with your own domain:

   ```sh
   ORIGIN=https://ironaut.example.com
   ```

2. Run `docker compose up -d`

Forms, including the sign-in form, are then refused at any other address. If people have been using a second address, tell them to open this one.

## Change the port

With [Cloudflare Tunnel](#cloudflare-tunnel), [your own proxy](#your-own-proxy) or [your own computer](#try-it-on-your-own-computer), the app is published on port 4766. To use another, set it in `.env`:

```sh
PUBLISHED_PORT=8080
```

On your own computer, change `ORIGIN` to match. Run `docker compose up -d` again, and point your tunnel or proxy at the new port.

## Settings

All of these go in `.env`. After changing it, run `docker compose up -d` again.

| Setting          | What it does                                                                                                                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DOMAIN`         | The domain Ironaut's Caddy serves                                                                                                                                                                   |
| `COMPOSE_FILE`   | Which compose files to use. Unset means Caddy with Let's Encrypt                                                                                                                                    |
| `PUBLISHED_PORT` | The port on the server the app is published on, with `compose.no-caddy.yaml`. Unset means 4766                                                                                                      |
| `PROXY_NETWORK`  | The Docker network your proxy's container is on, with `compose.proxy-network.yaml`                                                                                                                  |
| `ADDRESS_HEADER` | The header your proxy puts the visitor's address in. Unset, the app ignores these headers                                                                                                           |
| `XFF_DEPTH`      | With `x-forwarded-for`, how many proxies you trust. Unset means 1                                                                                                                                   |
| `ORIGIN`         | The address people open. Needed to connect apps that sign in, such as Claude, ChatGPT and Gemini, for [local use](#try-it-on-your-own-computer), or if your proxy doesn't pass the `Host` header on |
| `BACKUPS_PATH`   | The folder to keep backups in. Unset means a Docker volume. See [Keep backups in another folder](backups.md#keep-backups-in-another-folder)                                                         |
| `TZ`             | The time zone for the nightly backup, such as `Europe/London`. Unset means UTC                                                                                                                      |
| `DATABASE_PATH`  | For [running from source](../development.md). Docker ignores it and keeps the database on a volume                                                                                                  |

## Upgrade

In the folder you cloned into:

```sh
git pull
docker compose up -d --build
```

Then [check it's running](#check-its-running). There are no numbered releases yet, so this gets the newest code on `main`.

The app updates the database itself when it starts. If the database's layout has to change, it [saves a backup](backups.md) first, and if that fails it stops without changing anything. `docker compose logs app` says why. If only the format of people's setups changes, it doesn't save a backup, but each person's earlier setups are kept.

Your data and backups are on volumes, so they survive the upgrade. To go back to the old version, see [Undo an upgrade](backups.md#undo-an-upgrade).

## Check it's running

`docker compose ps` shows the app as `healthy` once it's answering. `docker compose logs app` shows what it's doing. Each container keeps about 30 MB of logs.

`/health` on your Ironaut address returns `ok`. It shows the server is answering, but doesn't query the database. With the app published on the server's port, you can also ask it there:

```sh
curl http://127.0.0.1:4766/health
```

If something isn't right:

- **The app isn't `healthy`, or keeps restarting**: `docker compose logs app` says why, such as a backup that failed before an upgrade
- **The page doesn't load**: if the app is healthy, the problem is in front of it. Check the DNS record, the open ports, and your proxy or tunnel. With Ironaut's Caddy, run `docker compose logs caddy`
- **Every form is refused, with "Cross-site POST form submissions are forbidden"**: the address in the browser doesn't match the one the app sees. If `ORIGIN` is set, it has to match exactly. If it isn't, your proxy has to pass the `Host` header on

## Uninstall

1. To keep your backups, [copy them off the server](backups.md#copy-backups-off-the-server) first
2. In the folder you cloned into, remove the containers and keep the data:

   ```sh
   docker compose down
   ```

   Or delete the database for good:

   ```sh
   docker compose down -v
   ```

   This deletes the backups too, unless `BACKUPS_PATH` puts them in a folder of your own.

3. You can then delete the folder you cloned into
