# Dev image for the FastAPI agent service. Source is bind-mounted by compose,
# so this only needs the interpreter and installed dependencies — uvicorn's
# --reload picks up code edits from the mount.
FROM python:3.12-slim

WORKDIR /app

# Install dependencies first so this layer is cached across source edits.
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy the app for standalone builds; compose overlays a bind-mount on top.
COPY . .

EXPOSE 8000

# Reinstall deps at container start (not just build time) so a newly-added
# requirement is picked up when the container is recreated/restarted, without
# --build. The bind-mount delivers new code live, but installed packages live in
# the image; without this the two drift apart and imports fail at runtime. When
# nothing changed, pip finds everything already satisfied and this is near-instant.
# `exec` replaces the shell so uvicorn becomes PID 1 and receives Docker's
# stop/restart signals directly (otherwise the shell swallows them).
# --host 0.0.0.0 makes the server reachable from outside the container;
# --reload restarts uvicorn when the mounted source changes.
CMD ["sh", "-c", "pip install --no-cache-dir -q -r requirements.txt && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"]
