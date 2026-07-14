# Dev image for the Express backend. Source is bind-mounted by compose, so
# `npm run dev` (tsx watch) hot-reloads on code edits from the mount.
FROM node:22-slim

# Prisma's query engine needs OpenSSL to detect libssl at runtime; node:22-slim
# doesn't include it, which otherwise produces a "failed to detect libssl"
# warning (and risks picking the wrong engine binary) on every start.
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies first so this layer is cached across source edits.
COPY package.json package-lock.json ./
RUN npm install

# Copy the app for standalone builds; compose overlays a bind-mount on top.
COPY . .

EXPOSE 3001

# Reinstall deps at container start (not just build time) so a newly-added
# package is picked up when the container is recreated/restarted, without
# --build. The bind-mount and the anonymous node_modules volume both persist
# across restarts, so without this the installed packages drift apart from
# package.json. When nothing changed, npm reconciles against the lockfile quickly.
# Then regenerate the Prisma client — the bind-mount overlays the host's
# app-backend/ on top of this image, which wipes out node_modules/.prisma from
# the image build, so it must be rebuilt to match the current schema.prisma.
# Then apply pending migrations — `prisma generate` only builds the client,
# it doesn't touch the database, so a fresh Postgres container has no tables
# until this runs, and the server crashes on its first query without it.
# `exec` replaces the shell so the dev server becomes PID 1 and receives Docker's
# stop/restart signals directly (otherwise the shell swallows them).
# tsx watch restarts the server when the mounted source changes.
CMD ["sh", "-c", "npm install && npx prisma generate && npx prisma migrate deploy && exec npm run dev"]
