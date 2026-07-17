// app-nav.tsx — the shared header navigation. A hamburger button opens a
// dropdown menu (Home / Chat / Papers), per the "ArXiv RAG Chat Minimal"
// design. All three items route to a real page (issue #61 turned Home from
// a disabled placeholder into a live entry). When a new routed view is
// added in App.tsx, add its entry to MENU_ITEMS.

import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import ThemeToggle from "@/components/theme-toggle";
import { useCorpusContext } from "@/hooks/corpus-provider";
import { useToast } from "@/toast";

// Message shown when a user clicks the locked Chat item (issue #97).
const CHAT_LOCKED_MESSAGE = "Ingest at least one paper to start chatting";

// One menu entry.
interface MenuItem {
  label: string;
  to: string;
  // Matches the current route exactly, mirroring NavLink's `end` prop —
  // "/" would otherwise match every path as a prefix.
  matchExact?: boolean;
  // When true, this item is locked while the corpus is empty (issue #97):
  // it shows a lock affordance and, when clicked, fires a toast instead of
  // navigating. Only the Chat item is gated this way.
  gated?: boolean;
}

const MENU_ITEMS: MenuItem[] = [
  { label: "Home", to: "/", matchExact: true },
  { label: "Chat", to: "/chat", gated: true },
  { label: "Sources", to: "/sources" },
];

export default function AppNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  // Corpus gate signal (issue #97): the Chat item is locked until at least
  // one paper is indexed. Read from the shared CorpusProvider so an ingest on
  // any surface updates the nav immediately. useToast lets a locked click
  // explain why.
  // isLoading gates the lock: hasCorpus is false while the corpus is still
  // loading, so locking off !hasCorpus alone would flash the lock (and could
  // fire a spurious toast) before we know whether the corpus is populated.
  const { hasCorpus, isLoading } = useCorpusContext();
  const { show } = useToast();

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

  // Whether this item is currently locked: a gated item (Chat) once the corpus
  // has loaded and has no indexed paper. While the corpus is still loading we
  // treat the item as unlocked so a populated corpus never flashes as locked.
  function isLocked(item: MenuItem): boolean {
    if (isLoading) {
      return false;
    }
    return item.gated === true && !hasCorpus;
  }

  // Handle a menu-item click. A locked item does not navigate — it fires a
  // toast explaining why chat is unavailable. Either way the menu closes.
  function selectItem(item: MenuItem) {
    if (isLocked(item)) {
      show(CHAT_LOCKED_MESSAGE);
    } else {
      navigate(item.to);
    }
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
              const locked = isLocked(item);
              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  aria-current={active ? "page" : undefined}
                  // aria-disabled (not the disabled attribute) so the locked
                  // Chat item still receives the click that fires the toast,
                  // while assistive tech announces it as unavailable.
                  aria-disabled={locked ? true : undefined}
                  onClick={() => selectItem(item)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-accent"
                >
                  <span className="flex-1">{item.label}</span>
                  {locked && (
                    // Lock glyph + "Locked" badge, matching the gated mockup.
                    <span
                      aria-hidden="true"
                      className="flex items-center gap-1 text-[10px] text-muted-foreground"
                    >
                      <span>🔒</span>
                      <span className="rounded bg-muted px-1 py-0.5">
                        Locked
                      </span>
                    </span>
                  )}
                  {active && !locked && (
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
