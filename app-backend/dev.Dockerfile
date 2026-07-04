# Dev image for the Express backend. Source is bind-mounted by compose, so
# `npm run dev` (tsx watch) hot-reloads on code edits from the mount.
FROM node:22-slim

WORKDIR /app

# Install dependencies first so this layer is cached across source edits.
COPY package.json package-lock.json ./
RUN npm install

# Copy the app for standalone builds; compose overlays a bind-mount on top.
COPY . .

EXPOSE 3001

# tsx watch restarts the server when the mounted source changes.
CMD ["npm", "run", "dev"]
