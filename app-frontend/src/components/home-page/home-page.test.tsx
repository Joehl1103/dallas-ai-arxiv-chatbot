// home-page/home-page.test.tsx
//
// Locks the home page's contract per issue #61's Acceptance Criteria:
// the hero copy renders, the two CTAs are real router links to the right
// routes (not raw <a href>s), the tech-stack chips name real technologies
// (no "[PLACEHOLDER]"/"Placeholder N" leftovers from the mockup), and the
// footer credits link out to the two GitHub profiles safely.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/toast";
import { CorpusProvider } from "@/hooks/corpus-provider";
import HomePage from "./index";
import type { ReactNode } from "react";

// HomePage's header renders AppNav, which needs router context (MemoryRouter)
// and theme context (ThemeProvider, for the header's ThemeToggle), so every
// render is wrapped in both.
function AllProviders({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <ThemeProvider>
        <ToastProvider>
          <CorpusProvider>{children}</CorpusProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

function renderHomePage() {
  return render(<HomePage />, { wrapper: AllProviders });
}

describe("HomePage", () => {
  it("renders the hero headline and eyebrow", () => {
    renderHomePage();

    expect(
      screen.getByRole("heading", {
        name: /ask your arxiv papers, get answers that cite their sources\./i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("arxiv.chat")).toBeInTheDocument();
  });

  it("renders a 'Start chatting' link to the chat route", () => {
    renderHomePage();

    const startChatting = screen.getByRole("link", {
      name: /start chatting/i,
    });
    expect(startChatting).toHaveAttribute("href", "/chat");
  });

  it("renders a 'View sources' link to the sources route", () => {
    renderHomePage();
    const viewSources = screen.getByRole("link", { name: /view sources/i });
    expect(viewSources).toHaveAttribute("href", "/sources");
  });

  it("renders the tech-stack chips with real technology names, not placeholders", () => {
    renderHomePage();

    const expectedChips = [
      "Ollama",
      "Qdrant",
      "FastAPI",
      "Deep Agent",
      "React/Vite",
      "Express",
    ];
    for (const chip of expectedChips) {
      expect(screen.getByText(chip)).toBeInTheDocument();
    }

    // No leftover mockup placeholder text anywhere on the page.
    expect(screen.queryByText(/placeholder/i)).not.toBeInTheDocument();
  });

  it("renders a real stack summary sentence instead of the mockup's bracketed placeholder", () => {
    renderHomePage();

    expect(screen.getByText(/ollama/i, { selector: "p" })).toBeInTheDocument();
  });

  it("renders footer credit links that open safely in a new tab", () => {
    renderHomePage();

    const joehl1103Link = screen.getByRole("link", { name: "joehl1103" });
    expect(joehl1103Link).toHaveAttribute(
      "href",
      "https://github.com/Joehl1103",
    );
    expect(joehl1103Link).toHaveAttribute("target", "_blank");
    expect(joehl1103Link).toHaveAttribute("rel", "noopener noreferrer");

    const hvmehtaLink = screen.getByRole("link", { name: "hvmehta" });
    expect(hvmehtaLink).toHaveAttribute("href", "https://github.com/hvmehta");
    expect(hvmehtaLink).toHaveAttribute("target", "_blank");
    expect(hvmehtaLink).toHaveAttribute("rel", "noopener noreferrer");

    const siddhantLink = screen.getByRole("link", {
      name: "siddhanttiwari19",
    });
    expect(siddhantLink).toHaveAttribute(
      "href",
      "https://github.com/siddhanttiwari19",
    );
    expect(siddhantLink).toHaveAttribute("target", "_blank");
    expect(siddhantLink).toHaveAttribute("rel", "noopener noreferrer");
  });
});
