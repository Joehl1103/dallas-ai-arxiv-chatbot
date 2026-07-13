// home-page/home-footer.tsx
//
// Footer credit line. Links are plain <a> tags (not react-router Links)
// because they point off-site to GitHub profiles, and open in a new tab
// with rel="noopener" so the new tab can't reach back into this page via
// window.opener.

export default function HomeFooter() {
  return (
    <p className="mt-10 font-mono text-[11.5px] leading-[1.6] text-muted-foreground/70 text-pretty">
      Made in 2026 for Dallas AI Summer workshop by{" "}
      <a
        href="https://github.com/Joehl1103"
        target="_blank"
        rel="noopener"
        className="underline underline-offset-2 hover:text-foreground"
      >
        joehl1103
      </a>{" "}
      and{" "}
      <a
        href="https://github.com/hvmehta"
        target="_blank"
        rel="noopener"
        className="underline underline-offset-2 hover:text-foreground"
      >
        hvmehta
      </a>
    </p>
  );
}
