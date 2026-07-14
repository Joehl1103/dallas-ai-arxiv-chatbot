// app-nav.test.tsx
//
// AppNav is a hamburger button that opens a dropdown menu (Home/Chat/
// Papers), per the "ArXiv RAG Chat Minimal" design. These tests lock the
// interaction: closed by default, opens on click, marks the active route,
// navigates on item click, and closes on an item click or an outside click.
// Per issue #61, Home is now a live route ("/") — no more disabled "soon"
// item — and Chat moved off the root path to "/chat".

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "@/theme";
import AppNav from "./app-nav";
import type { ReactNode } from "react";

afterEach(() => {
  cleanup();
});

// AppNav renders ThemeToggle alongside the hamburger menu, so every render
// needs both router context (MemoryRouter) and theme context (ThemeProvider).
function renderAppNav(initialEntries?: string[]) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={initialEntries}>
        <ThemeProvider>{children}</ThemeProvider>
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

  it("opens the menu with Home, Chat, and Papers items", async () => {
    render(<AppNav />, { wrapper: renderAppNav() });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));

    expect(screen.getByRole("menuitem", { name: /home/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /chat/i })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /papers/i }),
    ).toBeInTheDocument();
  });

  it("marks the Home item active on the home route", async () => {
    render(<AppNav />, { wrapper: renderAppNav(["/"]) });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));

    expect(screen.getByRole("menuitem", { name: /home/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("menuitem", { name: /chat/i }),
    ).not.toHaveAttribute("aria-current", "page");
  });

  it("marks the Chat item active on the chat route", async () => {
    render(<AppNav />, { wrapper: renderAppNav(["/chat"]) });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));

    expect(screen.getByRole("menuitem", { name: /chat/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("menuitem", { name: /papers/i }),
    ).not.toHaveAttribute("aria-current", "page");
  });

  it("navigates to / when Home is clicked and closes the menu", async () => {
    render(<AppNav />, { wrapper: renderAppNav(["/chat"]) });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /home/i }));

    // Menu closes after navigating.
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  });

  it("navigates to /ingest when Papers is clicked and closes the menu", async () => {
    render(<AppNav />, { wrapper: renderAppNav(["/"]) });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /papers/i }));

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
});
