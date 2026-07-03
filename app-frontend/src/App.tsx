// App.tsx — route table. The router itself (BrowserRouter) is mounted in
// main.tsx; add new views here as a Route plus a link in AppNav.
import { Routes, Route, Navigate } from "react-router";
import ChatPage from "@/components/chat-page";
import IngestPage from "@/components/ingest-page";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ChatPage />} />
      <Route path="/ingest" element={<IngestPage />} />
      {/* Unknown paths fall back to the chat view. */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
