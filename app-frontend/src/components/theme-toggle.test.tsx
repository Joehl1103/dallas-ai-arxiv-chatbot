// theme-toggle.test.tsx — behavioral spec for the ThemeToggle button (#57).
//
// Confirms the icon/state contract: Sun while dark (click -> go light), Moon
// while light (click -> go dark), and that a click flips the shared theme
// context (verified both via icon swap and the <html> class, since other
// consumers of useTheme rely on that class being in sync).

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@/theme";
import ThemeToggle from "./theme-toggle";

// Small helper so every test renders ThemeToggle inside the provider it
// depends on, without repeating the wrapper markup in each case.
function renderThemeToggle() {
  return render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );
}

describe("ThemeToggle", () => {
  afterEach(() => {
    cleanup();
    document.documentElement.classList.remove("dark");
  });

  it("renders a Sun icon while the app is in dark mode", () => {
    renderThemeToggle();

    const button = screen.getByRole("button", { name: "Toggle theme" });
    expect(button.querySelector(".lucide-sun")).not.toBeNull();
    expect(button.querySelector(".lucide-moon")).toBeNull();
  });

  it("swaps to a Moon icon after a click switches the app to light mode", async () => {
    const user = userEvent.setup();
    renderThemeToggle();

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));

    const button = screen.getByRole("button", { name: "Toggle theme" });
    expect(button.querySelector(".lucide-moon")).not.toBeNull();
    expect(button.querySelector(".lucide-sun")).toBeNull();
  });

  it("removes the dark class from <html> after a click", async () => {
    const user = userEvent.setup();
    renderThemeToggle();

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));

    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("flips back to the Sun icon and dark class on a second click", async () => {
    const user = userEvent.setup();
    renderThemeToggle();

    const button = screen.getByRole("button", { name: "Toggle theme" });
    await user.click(button);
    await user.click(button);

    expect(button.querySelector(".lucide-sun")).not.toBeNull();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
