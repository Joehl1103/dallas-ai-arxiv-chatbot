import { createApp } from "./server"

// Thin entry point: build the app and start listening. Kept separate from
// server.ts so tests can import the app without opening a real socket.
const PORT = Number(process.env.PORT) || 3001

const app = createApp()

app.listen(PORT, function onListening() {
  console.log(`Backend listening on http://localhost:${PORT}`)
})
