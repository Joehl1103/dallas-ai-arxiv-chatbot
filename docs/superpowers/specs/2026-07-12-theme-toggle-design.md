# Dark/light mode toggle — design (#57)

## Problem

The app renders dark-only. `index.html` has a static `class="dark"` on `<html>`
that nothing ever toggles. There is no way for a user to switch to light mode.

## What already exists (so this is small)

`app-frontend/src/index.css` already defines **complete light and dark token
sets** (shadcn-style CSS custom properties): a `:root { … }` block with light
values and a `.dark { … }` block with the zinc-dark values. Every color in the
app is driven by these tokens. So switching themes is entirely a matter of
toggling the `.dark` class on `<html>` at runtime — **no color/token work**.

Also already installed: `lucide-react` (Sun/Moon icons) and `ui/button.tsx`
(with `variant="ghost"` and `size="icon-sm"`). Nothing new needs adding to
package.json. `next-themes` is NOT used and is not needed for this scope.

## Behavior (per product decisions)

- **Starts dark on every load** — same first paint as today.
- **Toggle flips dark ↔ light for the current session only.**
- **No persistence, no OS detection** — reload resets to dark. (Plain React
  state; no `localStorage`, no `matchMedia`.)
- **Toggle lives top-right** in the shared header, visible on both the chat and
  papers pages.

## Design — three small pieces

### 1. `ThemeProvider` + `useTheme` (`app-frontend/src/theme/`)

A tiny React context so theme state is single-sourced (industry-standard
pattern; keeps state correct if the layout grows a second consumer):

- State: `theme: "dark" | "light"`, initialized to `"dark"`.
- `toggleTheme()` flips it.
- An effect syncs state → DOM:
  `document.documentElement.classList.toggle("dark", theme === "dark")`.
- No `localStorage` / no `matchMedia` (session-only).

`ThemeProvider` wraps `<App/>` in `main.tsx` (inside `BrowserRouter`).

**Flash-of-wrong-theme:** the initial state is `"dark"` and `index.html` keeps
its existing `class="dark"` as the pre-mount default, so the first paint matches
the hook's initial state — no flicker. The hook takes ownership after mount.

### 2. `ThemeToggle` component (`app-frontend/src/components/theme-toggle.tsx`)

- Reuses `Button` (`variant="ghost" size="icon-sm"`).
- Renders `Sun` icon in dark mode (click → light) and `Moon` in light mode
  (click → dark), from `lucide-react`.
- Accessible label: `aria-label="Toggle theme"`.
- `onClick` → `toggleTheme()`.

### 3. Placement — `app-nav.tsx`

Drop `<ThemeToggle />` into the shared `AppNav` (top-right), so it appears on
both the chat and papers page headers with a single edit.

## Tests (Vitest + Testing Library)

- `useTheme`: `toggleTheme()` flips state and toggles the `.dark` class on
  `document.documentElement`.
- `ThemeToggle`: renders the correct icon for each theme; clicking it flips the
  theme (assert the icon swaps and/or the class changes).
- Existing suite stays green.

## Out of scope

- Persistence / remembering the choice across reloads.
- OS `prefers-color-scheme` detection.
- Any change to the color tokens themselves (both sets already exist).
- A 3-way Light/Dark/System control (session-only two-state only).

## Side finding (not fixed here)

`@fontsource-variable/geist` is in `package.json` but appears not to be imported
anywhere, while `index.css` references `"Geist Variable"`. The Geist font may not
actually be loading. Out of scope for #57 — flag as a separate issue. (Note: the
#54 design import also touches fonts, so coordinate there.)

## Acceptance criteria

See issue #57.
