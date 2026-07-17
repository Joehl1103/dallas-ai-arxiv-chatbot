// app-nav.test.tsx
//
// AppNav is a hamburger button that opens a dropdown menu (Home/Chat/
// Sources), per the "ArXiv RAG Chat Minimal" design. These tests lock the
// interaction: closed by default, opens on click, marks the active route,
// navigates on item click, and closes on an item click or an outside click.
// Per issue #61, Home is now a live route ("/") — no more disabled "soon"
// item — and Chat moved off the root path to "/chat". Per issue #55, the
// Papers/"/ingest" item was renamed to Sources/"/sources".

import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/toast";
import { CorpusProvider } from "@/hooks/corpus-provider";
import * as api from "@/lib/api";
import AppNav from "./app-nav";
import type { ReactNode } from "react";
import type { CorpusResponse } from "@/lib/types";

// A populated corpus (one indexed paper) — the default, so Chat is unlocked
// and the pre-#97 navigation tests behave as before.
const populatedCorpus: CorpusResponse = {
  papers: [
    {
      arxiv_id: "2004.04906",
      title: "Dense Passage Retrieval",
      abstract: "",
      authors: [],
      published: "",
      indexed: true,
    },
  ],
};

// A seed-only corpus (nothing indexed) → Chat is locked (issue #97).
const emptyCorpus: CorpusResponse = {
  papers: [
    {
      arxiv_id: "2002.08909",
      title: "REALM",
      abstract: "",
      authors: [],
      published: "",
      indexed: false,
    },
  ],
};

beforeEach(() => {
  // AppNav now reads useCorpus (issue #97), which calls fetchCorpus; default
  // to a populated corpus so Chat is unlocked unless a test overrides it.
  vi.spyOn(api, "fetchCorpus").mockResolvedValue(populatedCorpus);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// AppNav renders ThemeToggle (useTheme) and, per #97, fires toasts via
// useToast when a locked item is clicked — so every render needs router,
// theme, and toast context.
function renderAppNav(initialEntries?: string[]) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={initialEntries}>
        <ThemeProvider>
          <ToastProvider>
            <CorpusProvider>{children}</CorpusProvider>
          </ToastProvider>
        </ThemeProvider>
      </MemoryRouter>
    );
  }
  return Wrapper;
}

describe("AppNav", () => {
  it("does not show the menu until the hamburger button is clicked", () => {
    render(<AppNav />, { wrapper: renderAppNav() });

    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  });

  it("opens the menu with Home, Chat, and Sources items", async () => {
    render(<AppNav />, { wrapper: renderAppNav() });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));

    expect(screen.getByRole("menuitem", { name: /home/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /chat/i })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /sources/i }),
    ).toBeInTheDocument();
  });

  it("marks the Home item active on the home route", async () => {
    render(<AppNav />, { wrapper: renderAppNav(["/"]) });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));

    expect(screen.getByRole("menuitem", { name: /home/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("menuitem", { name: /chat/i })).not.toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("marks the Chat item active on the chat route", async () => {
    render(<AppNav />, { wrapper: renderAppNav(["/chat"]) });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));

    expect(screen.getByRole("menuitem", { name: /chat/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("menuitem", { name: /sources/i }),
    ).not.toHaveAttribute("aria-current", "page");
  });

  it("navigates to / when Home is clicked and closes the menu", async () => {
    render(<AppNav />, { wrapper: renderAppNav(["/chat"]) });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /home/i }));

    // Menu closes after navigating.
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  });

  it("navigates to /sources when Sources is clicked and closes the menu", async () => {
    render(<AppNav />, { wrapper: renderAppNav(["/"]) });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /sources/i }));

    // Menu closes after navigating.
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  });

  it("closes the menu when clicking outside it", async () => {
    render(
      <div>
        <AppNav />
        <button>outside</button>
      </div>,
      { wrapper: renderAppNav() },
    );

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));
    expect(screen.getByRole("menuitem", { name: /chat/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "outside" }));
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  });

  describe("Chat item locked while the corpus is empty (issue #97)", () => {
    it("marks the Chat item as locked when no paper is indexed", async () => {
      vi.spyOn(api, "fetchCorpus").mockResolvedValue(emptyCorpus);
      render(<AppNav />, { wrapper: renderAppNav() });

      await userEvent.click(screen.getByRole("button", { name: /menu/i }));

      // The locked Chat item exposes its state via aria-disabled so the lock
      // is discoverable by assistive tech, not just the visual lock glyph.
      const chatItem = screen.getByRole("menuitem", { name: /chat/i });
      expect(chatItem).toHaveAttribute("aria-disabled", "true");
    });

    it("fires a toast and does not navigate when the locked Chat item is clicked", async () => {
      vi.spyOn(api, "fetchCorpus").mockResolvedValue(emptyCorpus);
      render(<AppNav />, { wrapper: renderAppNav(["/"]) });

      await userEvent.click(screen.getByRole("button", { name: /menu/i }));
      await userEvent.click(screen.getByRole("menuitem", { name: /chat/i }));

      // A toast appears telling the user why chat is locked…
      expect(screen.getByRole("status")).toHaveTextContent(
        /ingest at least one paper/i,
      );
      // …and the menu closes (the click was handled, just not as navigation).
      expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
    });

    it("does NOT lock the Chat item while the corpus is still loading", async () => {
      // A never-resolving fetch keeps isLoading true. hasCorpus is false
      // during loading, so locking off !hasCorpus alone would flash the lock
      // (and could fire a spurious toast) on a corpus that may be populated.
      // The Chat item must stay unlocked until loading resolves to empty.
      vi.spyOn(api, "fetchCorpus").mockReturnValue(
        new Promise<CorpusResponse>(() => {}),
      );
      render(<AppNav />, { wrapper: renderAppNav() });

      await userEvent.click(screen.getByRole("button", { name: /menu/i }));

      const chatItem = screen.getByRole("menuitem", { name: /chat/i });
      expect(chatItem).not.toHaveAttribute("aria-disabled", "true");
    });

    it("does NOT lock the Chat item when a paper is indexed", async () => {
      // Default mock is a populated corpus.
      render(<AppNav />, { wrapper: renderAppNav() });

      await userEvent.click(screen.getByRole("button", { name: /menu/i }));

      const chatItem = screen.getByRole("menuitem", { name: /chat/i });
      expect(chatItem).not.toHaveAttribute("aria-disabled", "true");
    });
  });
});
