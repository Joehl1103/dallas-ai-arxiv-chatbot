// home-page/home-footer.tsx
//
// Footer credit line. Links are plain <a> tags (not react-router Links)
// because they point off-site to GitHub profiles, and open in a new tab
// with rel="noopener" so the new tab can't reach back into this page via
// window.opener.

export default function HomeFooter() {
      {["joehl1103", "hvmehta"].map((name, i, arr) => (
        <Fragment key={name}>
          {i > 0 && <> and{" "}</>}
          <a
            href={`https://github.com/${name}`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            {name}
          </a>
          {i < arr.length - 1 && <> </>}
        </Fragment>
      ))}
    </p>
  );
}
