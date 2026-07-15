// home-page/home-footer.tsx
//
// Footer credit line. Links are plain <a> tags (not react-router Links)
// because they point off-site to GitHub profiles, and open in a new tab
// with rel="noopener noreferrer" so the new tab can't reach back into this
// page via window.opener and the destination can't see the referrer URL.

import { Fragment } from "react";

// The contributors credited in the footer, rendered in order and joined with
// "and". `handle` is the profile path (GitHub usernames are case-sensitive in
// the canonical URL) and `label` is the lower-cased display text. Kept as an
// array so adding a contributor is a one-line change.
const CONTRIBUTORS = [
  { handle: "Joehl1103", label: "joehl1103" },
  { handle: "hvmehta", label: "hvmehta" },
  { handle: "siddhanttiwari19", label: "siddhanttiwari19" },
];

export default function HomeFooter() {
  return (
    <p className="mt-10 font-mono text-[11.5px] leading-[1.6] text-muted-foreground/70 text-pretty">
      Made in 2026 for Dallas AI Summer workshop by{" "}
      {CONTRIBUTORS.map((contributor, index) => {
        // Insert " and " before every contributor except the first.
        const isFirst = index === 0;
        return (
          <Fragment key={contributor.handle}>
            {!isFirst && <>and{" "}</>}
            <a
              href={`https://github.com/${contributor.handle}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              {contributor.label}
            </a>{" "}
          </Fragment>
        );
      })}
    </p>
  );
}
