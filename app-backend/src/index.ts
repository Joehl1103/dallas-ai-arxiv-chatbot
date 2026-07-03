import { createApp } from "./server"
import { createAgentClient } from "./agent-client"
import { createInMemoryExchangeStore } from "./exchange-store"

// Thin entry point: compose the real dependencies, build the app, and start
// listening. Kept separate from server.ts so tests can import the app with
// fake dependencies and without opening a real socket.
const PORT = Number(process.env.PORT) || 3001
const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL ?? "http://localhost:8000"

const app = createApp({
  agentClient: createAgentClient({ baseUrl: AGENT_SERVICE_URL }),
  exchangeStore: createInMemoryExchangeStore(),
})

app.listen(PORT, function onListening() {
  // The integration test helper waits for the "Backend listening" prefix —
  // keep it if you change this line.
  console.log(`Backend listening on http://localhost:${PORT}`)
  console.log(`Agent service URL: ${AGENT_SERVICE_URL}`)
})
