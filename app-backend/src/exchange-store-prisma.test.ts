// backend/src/exchange-store-prisma.test.ts
//
// Unit tests for createPrismaExchangeStore. The PrismaClient is hand-rolled
// with vi.fn() mocks rather than hitting a real database — these tests
// verify our query-building logic (what we ask Prisma to do), not Prisma
// itself or a live Postgres instance. See
// docs/superpowers/specs/2026-07-07-postgres-schema-design.md for the
// "Data flow" section this implementation follows.
import { describe, test, expect, vi } from "vitest";
import { createPrismaExchangeStore } from "./exchange-store-prisma";
import type { AgentSourceCitation } from "./agent-client";

// Two citations, deliberately out of citation_number order, so tests can
// confirm get()/list() reconstruct sources ordered by citation_number
// rather than insertion order.
const SOURCES: AgentSourceCitation[] = [
  {
    n: 1,
    chunk_id: "chunk-a",
    score: 0.91,
    title: "Dense Passage Retrieval",
    arxiv_id: "2004.04906",
    section: "Introduction",
    chunk_index: 0,
    text: "DPR uses dual encoders...",
  },
  {
    n: 2,
    chunk_id: "chunk-b",
    score: 0.77,
    title: "Attention Is All You Need",
    arxiv_id: "1706.03762",
    section: "Model Architecture",
    chunk_index: 3,
    text: "The Transformer follows this overall architecture...",
  },
];

const CREATE_INPUT = {
  query: "What is DPR?",
  answer: "Dense passage retrieval [1]",
  sources: SOURCES,
  user_id: "alice",
};

// Builds a fake PrismaClient whose delegate methods are vi.fn()s returning
// whatever the test configures. $transaction runs the callback with this
// same fake client, matching Prisma's interactive-transaction API — so
// store code written against `tx.user.upsert(...)` etc. works unmodified
// under test.
function createFakePrismaClient() {
  const client = {
    user: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
    },
    session: {
      create: vi.fn(),
    },
    paper: {
      upsert: vi.fn(),
    },
    exchange: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => {
      return callback(client);
    }),
  };
  return client;
}

describe("createPrismaExchangeStore", () => {
  describe("create", () => {
    test("runs all writes inside a single $transaction", async () => {
      const prisma = createFakePrismaClient();
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.paper.upsert
        .mockResolvedValueOnce({ id: "paper-1", arxivId: "2004.04906" })
        .mockResolvedValueOnce({ id: "paper-2", arxivId: "1706.03762" });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const store = createPrismaExchangeStore(prisma as never);
      await store.create(CREATE_INPUT);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    test("finds-or-creates the user by upserting on username", async () => {
      const prisma = createFakePrismaClient();
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.paper.upsert.mockResolvedValue({
        id: "paper-1",
        arxivId: "2004.04906",
      });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const store = createPrismaExchangeStore(prisma as never);
      await store.create(CREATE_INPUT);

      expect(prisma.user.upsert).toHaveBeenCalledWith({
        where: { username: "alice" },
        update: {},
        create: { username: "alice" },
      });
    });

    test("creates a session titled from the query, truncated to 60 chars", async () => {
      const prisma = createFakePrismaClient();
      const longQuery =
        "This is a deliberately long query that exceeds sixty characters in total length by a wide margin";
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.paper.upsert.mockResolvedValue({
        id: "paper-1",
        arxivId: "2004.04906",
      });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: longQuery,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const store = createPrismaExchangeStore(prisma as never);
      await store.create({
        ...CREATE_INPUT,
        query: longQuery,
        sources: [SOURCES[0]],
      });

      expect(prisma.session.create).toHaveBeenCalledWith({
        data: {
          userId: "user-1",
          title: longQuery.slice(0, 60),
        },
      });
      expect(longQuery.slice(0, 60).length).toBe(60);
    });

    test("does not truncate a query already under 60 chars", async () => {
      const prisma = createFakePrismaClient();
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.paper.upsert.mockResolvedValue({
        id: "paper-1",
        arxivId: "2004.04906",
      });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const store = createPrismaExchangeStore(prisma as never);
      await store.create({ ...CREATE_INPUT, sources: [SOURCES[0]] });

      expect(prisma.session.create).toHaveBeenCalledWith({
        data: {
          userId: "user-1",
          title: CREATE_INPUT.query,
        },
      });
    });

    test("upserts a paper per source, keyed by arxiv_id, with source_url left null", async () => {
      const prisma = createFakePrismaClient();
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.paper.upsert
        .mockResolvedValueOnce({ id: "paper-1", arxivId: "2004.04906" })
        .mockResolvedValueOnce({ id: "paper-2", arxivId: "1706.03762" });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const store = createPrismaExchangeStore(prisma as never);
      await store.create(CREATE_INPUT);

      expect(prisma.paper.upsert).toHaveBeenCalledTimes(2);
      expect(prisma.paper.upsert).toHaveBeenNthCalledWith(1, {
        where: { arxivId: "2004.04906" },
        update: { title: "Dense Passage Retrieval" },
        create: {
          arxivId: "2004.04906",
          title: "Dense Passage Retrieval",
          sourceUrl: null,
        },
      });
      expect(prisma.paper.upsert).toHaveBeenNthCalledWith(2, {
        where: { arxivId: "1706.03762" },
        update: { title: "Attention Is All You Need" },
        create: {
          arxivId: "1706.03762",
          title: "Attention Is All You Need",
          sourceUrl: null,
        },
      });
    });

    test("creates the exchange with a citation per source, mapping fields correctly", async () => {
      const prisma = createFakePrismaClient();
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.paper.upsert
        .mockResolvedValueOnce({ id: "paper-1", arxivId: "2004.04906" })
        .mockResolvedValueOnce({ id: "paper-2", arxivId: "1706.03762" });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const store = createPrismaExchangeStore(prisma as never);
      await store.create(CREATE_INPUT);

      expect(prisma.exchange.create).toHaveBeenCalledWith({
        data: {
          sessionId: "session-1",
          query: CREATE_INPUT.query,
          answer: CREATE_INPUT.answer,
          citations: {
            create: [
              {
                citationNumber: 1,
                score: 0.91,
                section: "Introduction",
                chunkId: "chunk-a",
                chunkIndex: 0,
                snippet: "DPR uses dual encoders...",
                paperId: "paper-1",
              },
              {
                citationNumber: 2,
                score: 0.77,
                section: "Model Architecture",
                chunkId: "chunk-b",
                chunkIndex: 3,
                snippet: "The Transformer follows this overall architecture...",
                paperId: "paper-2",
              },
            ],
          },
        },
      });
    });

    test("returns the Exchange shape: original sources, user_id, ISO created_at", async () => {
      const prisma = createFakePrismaClient();
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.paper.upsert
        .mockResolvedValueOnce({ id: "paper-1", arxivId: "2004.04906" })
        .mockResolvedValueOnce({ id: "paper-2", arxivId: "1706.03762" });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const store = createPrismaExchangeStore(prisma as never);
      const result = await store.create(CREATE_INPUT);

      expect(result).toEqual({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        sources: SOURCES,
        user_id: "alice",
        created_at: "2026-07-07T00:00:00.000Z",
      });
    });

    test("handles an exchange with zero sources (no citations, no paper upserts)", async () => {
      const prisma = createFakePrismaClient();
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const store = createPrismaExchangeStore(prisma as never);
      const result = await store.create({ ...CREATE_INPUT, sources: [] });

      expect(prisma.paper.upsert).not.toHaveBeenCalled();
      expect(prisma.exchange.create).toHaveBeenCalledWith({
        data: {
          sessionId: "session-1",
          query: CREATE_INPUT.query,
          answer: CREATE_INPUT.answer,
          citations: { create: [] },
        },
      });
      expect(result.sources).toEqual([]);
    });

    test("skips a citation with a missing or blank arxiv_id instead of upserting it", async () => {
      const prisma = createFakePrismaClient();
      prisma.user.upsert.mockResolvedValue({ id: "user-1", username: "alice" });
      prisma.session.create.mockResolvedValue({ id: "session-1" });
      prisma.paper.upsert.mockResolvedValue({
        id: "paper-1",
        arxivId: "2004.04906",
      });
      prisma.exchange.create.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
      });

      const malformedSource = { ...SOURCES[1], arxiv_id: "" };
      const store = createPrismaExchangeStore(prisma as never);
      const result = await store.create({
        ...CREATE_INPUT,
        sources: [SOURCES[0], malformedSource],
      });

      // Only the valid source's paper gets upserted...
      expect(prisma.paper.upsert).toHaveBeenCalledTimes(1);
      expect(prisma.paper.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ where: { arxivId: "2004.04906" } }),
      );
      // ...and only its citation is created; the malformed one is dropped
      // rather than aborting the transaction.
      const citationsCreated =
        prisma.exchange.create.mock.calls[0][0].data.citations.create;
      expect(citationsCreated).toHaveLength(1);
      expect(citationsCreated[0].citationNumber).toBe(SOURCES[0].n);
      // The returned sources must reflect only what was persisted, so a later
      // get() of this exchange reports the same citations — not the dropped one.
      expect(result.sources).toEqual([SOURCES[0]]);
    });
  });

  describe("get", () => {
    test("reconstructs the Exchange shape from a found row, ordered by citation_number", async () => {
      const prisma = createFakePrismaClient();
      prisma.exchange.findUnique.mockResolvedValue({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
        session: {
          user: { id: "user-1", username: "alice" },
        },
        citations: [
          {
            citationNumber: 2,
            score: 0.77,
            section: "Model Architecture",
            chunkId: "chunk-b",
            chunkIndex: 3,
            snippet: "The Transformer follows this overall architecture...",
            paper: {
              arxivId: "1706.03762",
              title: "Attention Is All You Need",
            },
          },
          {
            citationNumber: 1,
            score: 0.91,
            section: "Introduction",
            chunkId: "chunk-a",
            chunkIndex: 0,
            snippet: "DPR uses dual encoders...",
            paper: { arxivId: "2004.04906", title: "Dense Passage Retrieval" },
          },
        ],
      });

      const store = createPrismaExchangeStore(prisma as never);
      const result = await store.get("exchange-1");

      expect(result).toEqual({
        id: "exchange-1",
        query: CREATE_INPUT.query,
        answer: CREATE_INPUT.answer,
        sources: SOURCES,
        user_id: "alice",
        created_at: "2026-07-07T00:00:00.000Z",
      });
    });

    test("queries with the citations+paper and session+user includes", async () => {
      const prisma = createFakePrismaClient();
      prisma.exchange.findUnique.mockResolvedValue(null);

      const store = createPrismaExchangeStore(prisma as never);
      await store.get("missing-id");

      expect(prisma.exchange.findUnique).toHaveBeenCalledWith({
        where: { id: "missing-id" },
        include: {
          citations: { include: { paper: true } },
          session: { include: { user: true } },
        },
      });
    });

    test("returns undefined when the exchange does not exist", async () => {
      const prisma = createFakePrismaClient();
      prisma.exchange.findUnique.mockResolvedValue(null);

      const store = createPrismaExchangeStore(prisma as never);
      const result = await store.get("nope");

      expect(result).toBeUndefined();
    });
  });

  describe("list", () => {
    test("returns every exchange ordered by created_at ascending", async () => {
      const prisma = createFakePrismaClient();
      prisma.exchange.findMany.mockResolvedValue([
        {
          id: "exchange-1",
          query: "first",
          answer: "first answer",
          createdAt: new Date("2026-07-07T00:00:00.000Z"),
          session: { user: { id: "user-1", username: "alice" } },
          citations: [],
        },
        {
          id: "exchange-2",
          query: "second",
          answer: "second answer",
          createdAt: new Date("2026-07-07T00:01:00.000Z"),
          session: { user: { id: "user-1", username: "alice" } },
          citations: [],
        },
      ]);

      const store = createPrismaExchangeStore(prisma as never);
      const result = await store.list();

      expect(prisma.exchange.findMany).toHaveBeenCalledWith({
        include: {
          citations: { include: { paper: true } },
          session: { include: { user: true } },
        },
        orderBy: { createdAt: "asc" },
      });
      expect(result).toEqual([
        {
          id: "exchange-1",
          query: "first",
          answer: "first answer",
          sources: [],
          user_id: "alice",
          created_at: "2026-07-07T00:00:00.000Z",
        },
        {
          id: "exchange-2",
          query: "second",
          answer: "second answer",
          sources: [],
          user_id: "alice",
          created_at: "2026-07-07T00:01:00.000Z",
        },
      ]);
    });

    test("returns an empty array when there are no exchanges", async () => {
      const prisma = createFakePrismaClient();
      prisma.exchange.findMany.mockResolvedValue([]);

      const store = createPrismaExchangeStore(prisma as never);
      const result = await store.list();

      expect(result).toEqual([]);
    });
  });
});
