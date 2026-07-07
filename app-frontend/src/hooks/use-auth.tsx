// use-auth.tsx — auth state for the whole app (issue #26). AuthProvider
// holds the logged-in user (or null) and persists it to localStorage so a
// page refresh keeps you logged in. Components read and change it through
// the useAuth() hook.
import { createContext, useContext, useState, useCallback } from "react";
import type { ReactNode } from "react";
import { loginApi } from "@/lib/api";
import type { AuthUser } from "@/lib/types";

// The localStorage key holding the logged-in user as JSON.
export const AUTH_STORAGE_KEY = "arxiv-chat-user";

interface AuthContextValue {
  user: AuthUser | null;
  login: (username: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Read the persisted user from localStorage. A missing or corrupt value
// (e.g. hand-edited JSON) is treated as logged out rather than crashing.
function readStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (raw === null) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    const hasValidShape =
      typeof parsed.id === "string" && typeof parsed.username === "string";
    if (hasValidShape) {
      return { id: parsed.id, username: parsed.username };
    }
    return null;
  } catch {
    return null;
  }
}

// Wraps the app; every component below it can call useAuth().
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(readStoredUser);

  // Log in by username: the backend find-or-creates the user. On success
  // the user is stored in state + localStorage; on failure the error
  // propagates so the login form can show it.
  const login = useCallback(async (username: string) => {
    const loggedIn = await loginApi({ username: username });
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(loggedIn));
    setUser(loggedIn);
  }, []);

  // Log out: forget the user everywhere. Route guards react by
  // redirecting to /login.
  const logout = useCallback(() => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user: user, login: login, logout: logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// Read the auth context. Throws when there is no provider above so a
// missing <AuthProvider> fails loudly in development instead of silently
// behaving as logged out.
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}
