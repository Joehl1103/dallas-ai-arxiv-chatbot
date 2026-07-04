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

# --host 0.0.0.0 makes the server reachable from outside the container;
# --reload restarts uvicorn when the mounted source changes.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
