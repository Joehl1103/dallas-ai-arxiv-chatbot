// app-nav.tsx — the shared header navigation. One NavLink per routed view;
// when a new view is added in App.tsx, add its link here.

import { NavLink } from "react-router";
import { cn } from "@/lib/utils";

const LINKS = [
  { to: "/", label: "Chat" },
  { to: "/ingest", label: "Ingest" },
];

export default function AppNav() {
  return (
    <nav aria-label="Main" className="flex items-center gap-1">
      {LINKS.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.to === "/"}
          className={({ isActive }) =>
            cn(
              "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              isActive
                ? "bg-accent text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )
          }
        >
          {link.label}
        </NavLink>
      ))}
    </nav>
  );
}
