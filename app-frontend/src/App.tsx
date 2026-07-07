// App.tsx — route table. The router itself (BrowserRouter) is mounted in
// main.tsx; add new views here as a Route plus a link in AppNav. Chat and
// ingest require a logged-in user (issue #26); /login is public.
import { Routes, Route, Navigate } from "react-router";
import ChatPage from "@/components/chat-page";
import IngestPage from "@/components/ingest-page";
import LoginPage from "@/components/login-page";
import RequireAuth from "@/components/require-auth";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <ChatPage />
          </RequireAuth>
        }
      />
      <Route
        path="/ingest"
        element={
          <RequireAuth>
            <IngestPage />
          </RequireAuth>
        }
      />
      {/* Unknown paths fall back to the chat view. */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
