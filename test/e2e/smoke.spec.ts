// E2E smoke spec: proves the harness itself before the real user-journey
// specs (ingest flow, chat golden path, empty-corpus chat hint) land on top
// of it. If this fails, the problem is the Playwright/webServer wiring
// (fake agent, backend subprocess, or frontend preview build), not a page.
//
// Asserts against the real home page's headline text (app-frontend/src/
// components/home-page/hero.tsx) — a stable string that only changes if the
// hero copy itself changes.

import { test, expect } from "@playwright/test";

test("home page loads and renders the real hero copy", async ({ page }) => {
  // baseURL (playwright.config.ts) points at the frontend's `vite preview`
  // server, so "/" resolves to the real production build.
  await page.goto("/");

  const headline = page.getByRole("heading", {
    name: "Ask your arXiv papers, get answers that cite their sources.",
  });
  await expect(headline).toBeVisible();
});
