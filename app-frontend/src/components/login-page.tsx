// login-page.tsx — the /login route (issue #26). Username-only entry:
// submitting calls POST /api/login via useAuth().login, which
// find-or-creates the user, then returns the visitor to the page the
// route guard bounced them from (or chat by default).
import { useState } from "react";
import { useLocation, useNavigate, Navigate } from "react-router";
import type { FormEvent } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Where to go after login: the page RequireAuth bounced us from, or chat.
  let destination = "/";
  if (location.state !== null && typeof location.state === "object") {
    const from = (location.state as { from?: unknown }).from;
    if (typeof from === "string") {
      destination = from;
    }
  }

  // Someone already logged in has no business on /login. This guard also
  // completes a successful submit: login() sets the user, this re-render
  // fires before the handler's navigate call, and it must honor the same
  // destination — hardcoding "/" here would swallow the redirect-back path.
  if (auth.user !== null) {
    return <Navigate to={destination} replace />;
  }

  // Submit the form: skip empty usernames, show an inline error when the
  // backend is unreachable or rejects the request.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Ignore re-submits while a login request is already in flight.
    if (isSubmitting) {
      return;
    }
    const trimmed = username.trim();
    if (trimmed.length === 0) {
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await auth.login(trimmed);
      navigate(destination, { replace: true });
    } catch {
      setError("Could not log in. Please try again.");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex h-screen items-center justify-center bg-background text-foreground">
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-border p-8"
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold">arXiv Chatbot</h1>
          <p className="text-sm text-muted-foreground">
            Enter a username to log in. New usernames are registered
            automatically.
          </p>
        </div>
        <Input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="username"
          aria-label="Username"
          autoFocus
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Logging in…" : "Log in"}
        </Button>
        {error !== null && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
