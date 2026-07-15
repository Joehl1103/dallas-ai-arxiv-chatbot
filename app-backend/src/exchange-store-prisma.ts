// backend/src/exchange-store-prisma.ts
//
// Prisma/Postgres implementation of the ExchangeStore interface defined in
// exchange-store.ts. See
// docs/superpowers/specs/2026-07-07-postgres-schema-design.md for the
// entity overview and the "Data flow" section this file implements.
import type { PrismaClient, Prisma } from "@prisma/client";
import type { Exchange, ExchangeStore } from "./exchange-store";
import type { AgentSourceCitation } from "./agent-client";

// Postgres session titles are sourced from the user's query, but we cap
// the length so a long question doesn't produce an unreadable title in a
// future session list UI.
const SESSION_TITLE_MAX_LENGTH = 60;

// The subset of PrismaClient methods this store calls, expressed as a type
// so both the real PrismaClient and Prisma's interactive-transaction
// client (the `tx` passed into `$transaction(async (tx) => ...)`) satisfy
// it. Prisma's own type for that callback argument is
// `Omit<PrismaClient, ITXClientDenyList>`, which is exactly what gets
// passed to the functions below.
type PrismaTransactionClient = Omit<
  PrismaClient,
  "$transaction" | "$connect" | "$disconnect" | "$on" | "$use" | "$extends"
>;

// Prisma's generated row shapes for the two queries get/list run: an
// exchange with its citations (each including its paper) and its session
// (including the user). Declaring this once keeps reconstructExchange's
// signature readable instead of inlining the include shape twice.
type ExchangeWithRelations = Prisma.ExchangeGetPayload<{
  include: {
    citations: { include: { paper: true } };
    session: { include: { user: true } };
  };
}>;

// Truncates a query down to the session-title length cap. Pulled out as
// its own function so the 60-char rule has one home instead of being
// repeated inline wherever a session gets created.
function toSessionTitle(query: string): string {
  return query.slice(0, SESSION_TITLE_MAX_LENGTH);
}

// Finds the user row for `username`, creating it if this is their first
// exchange. We upsert (rather than findUnique + conditionally create)
// because the store has no separate "register" step yet — every chat
// request either finds an existing user or silently creates one, per the
// spec's "Login vs register" decision (username-only stub, #26 wires real
// login later).
async function findOrCreateUser(tx: PrismaTransactionClient, username: string) {
  return tx.user.upsert({
    where: { username },
    update: {},
    create: { username },
  });
}

// Creates a new session for this exchange. The frontend has no session
// concept yet, so per the spec's "Bridge decision" every exchange starts
// its own session titled from its query — when session support lands,
// this becomes "reuse session_id if provided, else create one" with no
// schema change needed.
async function createSessionForExchange(
  tx: PrismaTransactionClient,
  userId: string,
  query: string,
) {
  return tx.session.create({
    data: {
      userId,
      title: toSessionTitle(query),
    },
  });
}

// The agent client parses the agent's JSON response without runtime
// validation, so a malformed response could put a null/undefined/empty
// arxiv_id on a citation despite the AgentSourceCitation type saying
// otherwise. Filtering here (rather than trusting the type) keeps a bad
// citation from aborting the whole chat transaction on a Prisma upsert
// error.
function hasValidArxivId(source: AgentSourceCitation): boolean {
  return typeof source.arxiv_id === "string" && source.arxiv_id.trim() !== "";
}

// Upserts a papers row per cited source, keyed by arxiv_id. We upsert
// (not just create) because the same paper is cited across many
// exchanges — the catalog should grow organically without duplicate rows.
// source_url isn't available from the agent's citation shape, so it's
// left null; a future ingestion path that knows the URL can update it.
async function upsertPapersForSources(
  tx: PrismaTransactionClient,
  sources: AgentSourceCitation[],
) {
  const papers = [];
  for (const source of sources) {
    const paper = await tx.paper.upsert({
      where: { arxivId: source.arxiv_id },
      update: { title: source.title },
      create: {
        arxivId: source.arxiv_id,
        title: source.title,
        sourceUrl: null,
      },
    });
    papers.push(paper);
  }
  return papers;
}

// Builds the citation rows to nest under exchange.create's `citations.create`.
// Each source's paper is looked up by array position since
// upsertPapersForSources ran the upserts in the same order as `sources`.
function buildCitationCreateInputs(
  sources: AgentSourceCitation[],
  papers: { id: string }[],
) {
  const citationInputs = [];
  for (let index = 0; index < sources.length; index++) {
    const source = sources[index];
    const paper = papers[index];
    citationInputs.push({
      citationNumber: source.n,
      score: source.score,
      section: source.section,
      chunkId: source.chunk_id,
      chunkIndex: source.chunk_index,
      snippet: source.text,
      paperId: paper.id,
    });
  }
  return citationInputs;
}

// Rebuilds the Exchange.sources array from an exchange's loaded citation
// rows (each including its joined paper). Citations aren't guaranteed to
// come back from the database in citation_number order, so we sort
// explicitly — the [n] markers in the answer text depend on this order
// matching what the user originally saw.
function reconstructSources(
  exchange: ExchangeWithRelations,
): AgentSourceCitation[] {
  const citationsByNumber = [...exchange.citations].sort(
    (a, b) => a.citationNumber - b.citationNumber,
  );

  const sources: AgentSourceCitation[] = [];
  for (const citation of citationsByNumber) {
    sources.push({
      n: citation.citationNumber,
      chunk_id: citation.chunkId,
      score: citation.score,
      title: citation.paper.title,
      arxiv_id: citation.paper.arxivId ?? "",
      section: citation.section,
      chunk_index: citation.chunkIndex,
      text: citation.snippet,
    });
  }
  return sources;
}

// Converts a loaded exchange row (with its citations/paper/session/user
// relations) into the public Exchange shape the ExchangeStore interface
// promises. This is the single place that maps Prisma's row shape back to
// the app's domain shape, used by both get() and list().
function reconstructExchange(exchange: ExchangeWithRelations): Exchange {
  return {
    id: exchange.id,
    query: exchange.query,
    answer: exchange.answer,
    sources: reconstructSources(exchange),
    user_id: exchange.session.user.username,
    created_at: exchange.createdAt.toISOString(),
  };
}

// The include shape shared by get() and list() so an exchange's citations
// (with their paper) and session (with its user) are always loaded
// together — reconstructExchange assumes both are present.
const EXCHANGE_WITH_RELATIONS_INCLUDE = {
  citations: { include: { paper: true } },
  session: { include: { user: true } },
} satisfies Prisma.ExchangeInclude;

// Builds an ExchangeStore backed by Postgres via Prisma. Behavior mirrors
// the in-memory store's interface exactly (see exchange-store.ts) so
// index.ts can swap implementations based on whether DATABASE_URL is set,
// with no changes to any route handler.
export function createPrismaExchangeStore(prisma: PrismaClient): ExchangeStore {
  return {
    async create(input) {
      // Drop citations with a missing/blank arxiv_id before persisting, so a
      // malformed agent response can't abort the transaction on a Prisma
      // upsert. Computed outside the transaction so the return below can
      // report exactly what was written, not the caller's raw input.
      const validSources = input.sources.filter(hasValidArxivId);

      // Everything below runs in one transaction: if any step fails (e.g.
      // the DB connection drops mid-write), the user/session/papers/exchange/
      // citations created so far all roll back together, rather than leaving
      // a session with no exchange.
      const exchange = await prisma.$transaction(async (tx) => {
        const user = await findOrCreateUser(tx, input.user_id);
        const session = await createSessionForExchange(
          tx,
          user.id,
          input.query,
        );
        const papers = await upsertPapersForSources(tx, validSources);
        const citationInputs = buildCitationCreateInputs(validSources, papers);

        return tx.exchange.create({
          data: {
            sessionId: session.id,
            query: input.query,
            answer: input.answer,
            citations: { create: citationInputs },
          },
        });
      });

      // The transaction returns the bare exchange row (no citations/paper
      // relations loaded). We return validSources — the citations actually
      // persisted — so the returned Exchange matches what a later get() of
      // the same id will report, no re-query needed.
      return {
        id: exchange.id,
        query: exchange.query,
        answer: exchange.answer,
        sources: validSources,
        user_id: input.user_id,
        created_at: exchange.createdAt.toISOString(),
      };
    },

    async get(id) {
      const exchange = await prisma.exchange.findUnique({
        where: { id },
        include: EXCHANGE_WITH_RELATIONS_INCLUDE,
      });

      if (exchange === null) {
        return undefined;
      }
      return reconstructExchange(exchange);
    },

    async list() {
      const exchanges = await prisma.exchange.findMany({
        include: EXCHANGE_WITH_RELATIONS_INCLUDE,
        orderBy: { createdAt: "asc" },
      });

      const result = [];
      for (const exchange of exchanges) {
        result.push(reconstructExchange(exchange));
      }
      return result;
    },
  };
}
