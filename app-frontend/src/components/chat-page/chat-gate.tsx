// chat-page/chat-gate.tsx — the /chat route guard (issue #97).
//
// Chat is locked until the corpus has at least one indexed paper. ChatGate
// is mounted at /chat in App.tsx in place of <ChatPage/> directly, and is the
// ONLY place that couples routing to corpus state. It owns no state of its
// own beyond what useCorpus hands it:
//
//   - still loading  → a neutral centered loading state (no chat chrome), so
//                      an empty-corpus user never sees a flash of chat before
//                      being redirected ("wait, then decide").
//   - has corpus     → render <ChatPage/> as normal.
//   - no corpus      → redirect to /sources (replace, so the back button
//                      doesn't bounce the user straight back into a locked
//                      route).

import { Navigate } from "react-router";
import ChatPage from "./index";
import { useCorpusContext } from "@/hooks/corpus-provider";

export default function ChatGate() {
  const { isLoading, hasCorpus } = useCorpusContext();

  // Wait for the corpus to resolve before deciding, so we never flash chat
  // then redirect (or redirect then reveal chat).
  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-foreground">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  // Empty corpus → send the user to Sources, where they can ingest. replace
  // keeps /chat out of history so Back doesn't return to a locked route.
  if (!hasCorpus) {
    return <Navigate to="/sources" replace />;
  }

  // Corpus populated → chat is unlocked.
  return <ChatPage />;
}
