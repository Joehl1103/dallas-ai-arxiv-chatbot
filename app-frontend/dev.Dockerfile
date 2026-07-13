# Dev image for the Vite/React frontend. Source is bind-mounted by compose, so
# the Vite dev server hot-reloads on code edits from the mount.
FROM node:22-slim

WORKDIR /app

# Install dependencies first so this layer is cached across source edits.
COPY package.json package-lock.json ./
RUN npm install

# Copy the app for standalone builds; compose overlays a bind-mount on top.
COPY . .

EXPOSE 5173

# Reinstall deps at container start (not just build time) so a newly-added
# package is picked up on the next `up` without --build. The bind-mount and the
# anonymous node_modules volume both persist across restarts, so without this
# the installed packages drift apart from package.json. When nothing changed,
# npm reconciles against the lockfile quickly.
# --host binds Vite to 0.0.0.0 so the dev server is reachable from the host;
# without it Vite listens only on the container's loopback.
CMD ["sh", "-c", "npm install && npm run dev -- --host"]
