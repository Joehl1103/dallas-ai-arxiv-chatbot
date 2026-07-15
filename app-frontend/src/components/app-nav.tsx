// app-nav.tsx — the shared header navigation. A hamburger button opens a
// dropdown menu (Home / Chat / Papers), per the "ArXiv RAG Chat Minimal"
// design. All three items route to a real page (issue #61 turned Home from
// a disabled placeholder into a live entry). When a new routed view is
// added in App.tsx, add its entry to MENU_ITEMS.

import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import ThemeToggle from "@/components/theme-toggle";

// One menu entry.
interface MenuItem {
  label: string;
  to: string;
  // Matches the current route exactly, mirroring NavLink's `end` prop —
  // "/" would otherwise match every path as a prefix.
  matchExact?: boolean;
}

const MENU_ITEMS: MenuItem[] = [
  { label: "Home", to: "/", matchExact: true },
  { label: "Chat", to: "/chat" },
  { label: "Sources", to: "/sources" },
];

export default function AppNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  // Close the menu on any click outside the nav container (button + panel).
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [menuOpen]);

  // Navigate to the clicked item's route and close the menu.
  function selectItem(item: MenuItem) {
    navigate(item.to);
    setMenuOpen(false);
  }

  // Whether this item's route matches the current location, for the active
  // green dot — same semantics as NavLink's `end` prop.
  function isActive(item: MenuItem): boolean {
    if (item.matchExact) {
      return location.pathname === item.to;
    }
    return location.pathname.startsWith(item.to);
  }

  return (
    <div className="flex w-full items-center justify-between">
      <div ref={containerRef} className="relative">
        {/* Hamburger button: three stacked bars, matches the design's 34px square */}
        <button
          type="button"
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="flex h-[34px] w-[34px] flex-col items-center justify-center gap-1 rounded-[9px] border border-border bg-card"
        >
          <span className="h-[1.5px] w-[15px] rounded-full bg-muted-foreground" />
          <span className="h-[1.5px] w-[15px] rounded-full bg-muted-foreground" />
          <span className="h-[1.5px] w-[15px] rounded-full bg-muted-foreground" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label="Main"
            className="absolute left-0 top-[42px] z-40 flex w-46 flex-col gap-0.5 rounded-xl border border-border bg-popover p-1.5 shadow-lg"
          >
            {MENU_ITEMS.map((item) => {
              const active = isActive(item);
              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  aria-current={active ? "page" : undefined}
                  onClick={() => selectItem(item)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-accent"
                >
                  <span className="flex-1">{item.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-green-500"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <ThemeToggle />
    </div>
  );
}
