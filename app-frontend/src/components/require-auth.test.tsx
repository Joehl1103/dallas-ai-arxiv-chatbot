// require-auth.test.tsx — behavioral spec for the route guard (issue #26):
// logged out → redirected to /login; logged in → children render.
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router";
import RequireAuth from "./require-auth";
import { AuthProvider, AUTH_STORAGE_KEY } from "@/hooks/use-auth";

// Render a guarded probe page at /protected with a /login probe route.
function renderGuarded() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/protected"]}>
        <Routes>
          <Route path="/login" element={<p>login page probe</p>} />
          <Route
            path="/protected"
            element={
              <RequireAuth>
                <p>protected content</p>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("RequireAuth", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("redirects to /login when nobody is logged in", () => {
    renderGuarded();

    expect(screen.getByText("login page probe")).toBeInTheDocument();
    expect(screen.queryByText("protected content")).not.toBeInTheDocument();
  });

  it("renders the protected content when a user is logged in", () => {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ id: "u-1", username: "joe" }),
    );

    renderGuarded();

    expect(screen.getByText("protected content")).toBeInTheDocument();
  });
});
