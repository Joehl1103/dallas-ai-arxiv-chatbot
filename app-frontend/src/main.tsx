import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
// Self-hosted Geist Sans (variable weight), the app's primary UI font.
// Geist Mono is loaded separately via a Google Fonts link in index.html,
// since no @fontsource-variable/geist-mono package is installed.
import "@fontsource-variable/geist/index.css";
import "./index.css";
import App from "./App.tsx";
import { ThemeProvider } from "./theme.tsx";
import { ToastProvider } from "./toast.tsx";
import { CorpusProvider } from "./hooks/corpus-provider.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        {/* ToastProvider wraps App so any route can raise a toast via
            useToast() — the locked-chat notice and the unlock confirmation
            (issue #97) both fire through it. */}
        <ToastProvider>
          {/* CorpusProvider owns the single corpus fetch shared by AppNav,
              ChatGate, SourcesPage, and the chat sidebar — so an ingest on one
              surface updates the chat gate everywhere (issue #97). */}
          <CorpusProvider>
            <App />
          </CorpusProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
