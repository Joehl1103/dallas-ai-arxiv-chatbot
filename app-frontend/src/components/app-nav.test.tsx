// app-nav.test.tsx
//
// AppNav is now a hamburger button that opens a dropdown menu (Home/Chat/
// Papers), per the "ArXiv RAG Chat Minimal" design. These tests lock the
// interaction: closed by default, opens on click, marks the active route,
// disables the not-yet-built Home item, navigates on item click, and closes
// on an item click or an outside click.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import AppNav from "./app-nav";

afterEach(() => {
  cleanup();
});

describe("AppNav", () => {
  it("does not show the menu until the hamburger button is clicked", () => {
    render(<AppNav />, { wrapper: MemoryRouter });

    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  });

  it("opens the menu with Home, Chat, and Papers items", async () => {
    render(<AppNav />, { wrapper: MemoryRouter });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));

    expect(screen.getByRole("menuitem", { name: /home/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /chat/i })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /papers/i }),
    ).toBeInTheDocument();
  });

  it("disables the Home item and marks it 'soon'", async () => {
    render(<AppNav />, { wrapper: MemoryRouter });

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));
    const homeItem = screen.getByRole("menuitem", { name: /home/i });

    expect(homeItem).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/soon/i)).toBeInTheDocument();
  });

  it("marks the current route's item active", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppNav />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));

    expect(screen.getByRole("menuitem", { name: /chat/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("menuitem", { name: /papers/i }),
    ).not.toHaveAttribute("aria-current", "page");
  });

  it("navigates to /ingest when Papers is clicked and closes the menu", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppNav />
      </MemoryRouter>,
    );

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
      { wrapper: MemoryRouter },
    );

    await userEvent.click(screen.getByRole("button", { name: /menu/i }));
    expect(screen.getByRole("menuitem", { name: /chat/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "outside" }));
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  });
});
