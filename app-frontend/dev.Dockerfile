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

# --host binds Vite to 0.0.0.0 so the dev server is reachable from the host;
# without it Vite listens only on the container's loopback.
CMD ["npm", "run", "dev", "--", "--host"]
