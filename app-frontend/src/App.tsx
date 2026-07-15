// App.tsx — route table. The router itself (BrowserRouter) is mounted in
// main.tsx; add new views here as a Route plus a link in AppNav.
//
// "/" is the home landing page (issue #61); the chat view moved to "/chat"
// to make room for it.
import { Routes, Route, Navigate } from "react-router";
import HomePage from "@/components/home-page";
import ChatPage from "@/components/chat-page";
import SourcesPage from "@/components/sources-page";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/chat" element={<ChatPage />} />
      <Route path="/sources" element={<SourcesPage />} />
      {/* Unknown paths fall back to the home page. */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
