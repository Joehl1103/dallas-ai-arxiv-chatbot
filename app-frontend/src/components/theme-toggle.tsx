// theme-toggle.tsx — the sun/moon button that flips light/dark mode (#57).

import { Sun, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/theme";

/**
 * Icon button placed top-right in the shared header (AppNav). Shows the icon
 * for the theme you'd switch TO on click: a Sun while dark (click for light),
 * a Moon while light (click for dark) — matching the icon to the destination
 * rather than the current state is the common convention for this control.
 */
export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Toggle theme"
      onClick={toggleTheme}
    >
      {theme === "dark" ? <Sun /> : <Moon />}
    </Button>
  );
}
