// theme.tsx — session-only dark/light theme state (issue #57).
//
// Single-sourced via React context so any number of components (currently
// just ThemeToggle, but the design doc anticipates more) read/write the same
// theme without duplicating state. Deliberately minimal: no localStorage, no
// matchMedia — the app always starts dark and forgets the choice on reload,
// per the product decision in docs/superpowers/specs/2026-07-12-theme-toggle-design.md.

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

// The two theme names line up 1:1 with the CSS token blocks already defined
// in index.css: ":root" (light) and ".dark" (dark).
type Theme = "dark" | "light";

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Always boot into dark mode. index.html keeps a static class="dark" on
  // <html> as the pre-mount default, so this initial state matches the very
  // first paint and there's no flash of the wrong theme.
  const [theme, setTheme] = useState<Theme>("dark");

  // Flips the current theme. Kept as a named function (rather than inlining
  // the setState call at the call site) so ThemeToggle can just call
  // toggleTheme() without knowing how the flip works.
  function toggleTheme() {
    if (theme === "dark") {
      setTheme("light");
    } else {
      setTheme("dark");
    }
  }

  // Every color in the app is driven by CSS custom properties scoped under
  // either ":root" (light) or ".dark" (dark) in index.css. Toggling the
  // "dark" class on <html> is the only DOM work needed to switch themes.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

// Reads the shared theme context. Throws if called outside a ThemeProvider
// so a missing provider fails loudly during development rather than
// silently returning undefined.
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
