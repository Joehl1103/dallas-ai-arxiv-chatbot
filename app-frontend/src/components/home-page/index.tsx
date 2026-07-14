// home-page/index.tsx
//
// The "/" landing page (issue #61): header + a centered hero column with
// the CTAs, a real tech-stack summary, and the footer credit. No state —
// every sub-component is static, so the page itself just lays them out.

import HomeHeader from "./home-header";
import Hero from "./hero";
import TechStack from "./tech-stack";
import HomeFooter from "./home-footer";

export default function HomePage() {
  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <HomeHeader />

      {/* Body: centered column, vertically and horizontally, matching the
          mockup's full-bleed centered hero. */}
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 text-center">
        <Hero />
        <TechStack />
        <HomeFooter />
      </div>
    </div>
  );
}
