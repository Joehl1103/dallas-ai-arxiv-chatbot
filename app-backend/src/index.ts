import { PrismaClient } from "@prisma/client"
import { createApp } from "./server"
import { createAgentClient } from "./agent-client"
import { createInMemoryExchangeStore } from "./exchange-store"
import { createPrismaExchangeStore } from "./exchange-store-prisma"
import type { ExchangeStore } from "./exchange-store"

// Thin entry point: compose the real dependencies, build the app, and start
// listening. Kept separate from server.ts so tests can import the app with
// fake dependencies and without opening a real socket.
const PORT = Number(process.env.PORT) || 3001
const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL ?? "http://localhost:8000"
const DATABASE_URL = process.env.DATABASE_URL

// Only non-undefined when we actually construct a PrismaClient below — kept
// as a module-level variable (rather than local to the if-block) so the
// shutdown handler further down can reach it to disconnect cleanly.
let prisma: PrismaClient | undefined

// Pick the exchange store based on whether DATABASE_URL is set. Postgres via
// Prisma is the real, persistent store; the in-memory store is a fallback so
// local dev works without Docker/Postgres running (e.g. a quick unit-test
// loop or a laptop without the compose stack up).
let exchangeStore: ExchangeStore
if (DATABASE_URL !== undefined && DATABASE_URL !== "") {
  prisma = new PrismaClient()
  exchangeStore = createPrismaExchangeStore(prisma)
  console.log("Exchange store: Postgres (Prisma) — DATABASE_URL is set")
} else {
  exchangeStore = createInMemoryExchangeStore()
  console.log("Exchange store: in-memory — DATABASE_URL is not set, chat history will not persist")
}

const app = createApp({
  agentClient: createAgentClient({ baseUrl: AGENT_SERVICE_URL }),
  exchangeStore,
})

const server = app.listen(PORT, function onListening() {
  // The integration test helper waits for the "Backend listening" prefix —
  // keep it if you change this line.
  console.log(`Backend listening on http://localhost:${PORT}`)
  console.log(`Agent service URL: ${AGENT_SERVICE_URL}`)
})

// Close the Prisma connection pool on shutdown so the process exits cleanly
// instead of leaving open sockets to Postgres. Only relevant when the
// Prisma store was constructed above.
async function shutdown() {
  server.close()
  if (prisma !== undefined) {
    await prisma.$disconnect()
  }
}

process.on("SIGTERM", shutdown)
process.on("SIGINT", shutdown)
