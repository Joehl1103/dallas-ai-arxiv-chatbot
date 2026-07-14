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

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
