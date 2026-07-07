// require-auth.tsx — route guard (issue #26). Wraps a protected page;
// when nobody is logged in it redirects to /login, remembering where the
// visitor was headed so LoginPage can send them back after login.
import { Navigate, useLocation } from "react-router";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";

export default function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.user === null) {
    return (
      <Navigate to="/login" replace state={{ from: location.pathname }} />
    );
  }
  return <>{children}</>;
}
