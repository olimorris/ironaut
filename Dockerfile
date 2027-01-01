# Bun installs packages and runs the build. Node runs the app (docs/adr/0001).
FROM node:24-slim AS base
WORKDIR /app

FROM base AS tools
# Keep the version the same as `packageManager` in package.json.
COPY --from=oven/bun:1.4.5-slim /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./

FROM tools AS build
# The build reads the commit from .git (docs/adr/T117). Without one, it shows no hash.
RUN apt-get update && apt-get install -y --no-install-recommends git
RUN bun install --frozen-lockfile --ignore-scripts
COPY . .
RUN bun run build

FROM tools AS dependencies
RUN bun install --frozen-lockfile --ignore-scripts --production

FROM base
ENV NODE_ENV=production
# Not Macronaut's 6227, so both can run on one machine.
ENV PORT=4766
# adapter-node's default of 512 KB would refuse setup files that the app accepts, up to 1 MB. This
# leaves room for the form around the file.
ENV BODY_SIZE_LIMIT=2M
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json ./
# The app applies these migrations when it starts.
COPY drizzle ./drizzle
COPY docker/entrypoint.sh ./docker/
# The commands run from the server, such as scripts/reset-password.ts, and the source they import.
# Node runs the TypeScript as it is.
COPY scripts ./scripts
COPY src/lib/server ./src/lib/server
COPY src/lib/weight.ts ./src/lib/
# The folders for the database and its backups. A new volume mounted on one gets the same owner.
RUN mkdir /data /backups && chown node:node /data /backups
USER node
EXPOSE 4766
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s --retries=3 \
	CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["sh", "/app/docker/entrypoint.sh"]
CMD ["node", "build"]
