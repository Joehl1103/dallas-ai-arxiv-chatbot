// sources-page/gate-banner.tsx
//
// The "chat is locked" notice shown on the Sources page while the corpus has
// no indexed paper (issue #97). It tells the user why chat is unavailable and
// that ingesting a paper below unlocks it automatically. SourcesPage renders
// this only while !hasCorpus, so it disappears the moment a paper is indexed.
//
// role="note" + an aria-label make the banner discoverable to assistive tech
// and give tests a stable handle ("chat is locked").

export default function GateBanner() {
  return (
    <div
      role="note"
      aria-label="Chat is locked"
      className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground"
    >
      <span aria-hidden="true">🔒</span>
      <span>
        Chat is locked — your corpus is empty. Ingest at least one paper below
        and the assistant unlocks automatically.
      </span>
    </div>
  );
}
