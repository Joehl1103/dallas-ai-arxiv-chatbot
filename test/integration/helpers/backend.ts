// Test helper: run the REAL backend as a child process for integration tests.
//
// The backend's entry point (app-backend/src/index.ts) reads PORT from the
// environment and logs "Backend listening on http://localhost:<port>" once the
// socket is open. This helper spawns that entry point, waits for the log line,
// and hands back the base URL plus a stop() to tear the process down.
//
// Spawning the real binary — rather than importing createApp() in-process —
// is deliberate: it exercises the exact process the operator runs, including
// index.ts's own listen() call and port handling.

import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Absolute path to the backend package (two levels up from this helper's
// directory: test/integration/helpers -> repo root -> app-backend).
const HELPER_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HELPER_DIR, "..", "..", "..");
const BACKEND_DIR = path.join(REPO_ROOT, "app-backend");

// A running backend instance: where to reach it, and how to stop it.
export interface RunningBackend {
  baseUrl: string;
  stop: () => Promise<void>;
}

// The log line the backend prints once it is ready to accept connections.
const READY_LOG = "Backend listening";

// Spawn the backend on the given port and resolve once it is listening.
// Rejects if the process exits early or fails to log readiness in time.
// `env` lets a test inject extra variables, e.g. AGENT_SERVICE_URL pointing
// at a fake agent server.
export function startBackend(
  port: number,
  env: Record<string, string> = {},
): Promise<RunningBackend> {
  return new Promise(function executor(resolve, reject) {
    // Run the backend via its own tsx entry point, in the backend package
    // directory, with PORT injected. `npm start` maps to `tsx src/index.ts`.
    const child: ChildProcess = spawn("npm", ["start"], {
      cwd: BACKEND_DIR,
      env: { ...process.env, PORT: String(port), ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });

    // Whether we've already settled the promise, so late events are ignored.
    let settled = false;

    // Build the stop() that kills the child and resolves when it has exited.
    function makeStop() {
      return function stop(): Promise<void> {
        return new Promise(function onStop(resolveStop) {
          if (child.exitCode !== null || child.signalCode !== null) {
            resolveStop();
            return;
          }
          child.once("exit", function onExit() {
            resolveStop();
          });
          child.kill("SIGTERM");
        });
      };
    }

    // Resolve the outer promise once, guarding against double-settle.
    function succeed() {
      if (settled) {
        return;
      }
      settled = true;
      resolve({
        baseUrl: `http://localhost:${port}`,
        stop: makeStop(),
      });
    }

    // Reject the outer promise once, guarding against double-settle.
    function fail(error: Error) {
      if (settled) {
        return;
      }
      settled = true;
      reject(error);
    }

    // Watch stdout for the readiness log line.
    child.stdout?.on("data", function onStdout(chunk: Buffer) {
      const text = chunk.toString();
      if (text.includes(READY_LOG)) {
        succeed();
      }
    });

    // Surface backend stderr to aid debugging when a test fails.
    child.stderr?.on("data", function onStderr(chunk: Buffer) {
      const text = chunk.toString();
      process.stderr.write(`[backend] ${text}`);
    });

    // If the process dies before logging readiness, fail loudly.
    child.once("exit", function onEarlyExit(code) {
      fail(new Error(`Backend exited early with code ${code}`));
    });

    // A spawn-level error (e.g. npm not found) also fails the startup.
    child.once("error", function onSpawnError(error) {
      fail(error);
    });
  });
}
