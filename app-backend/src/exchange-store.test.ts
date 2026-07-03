// backend/src/exchange-store.test.ts
import { describe, test, expect } from "vitest"
import { createInMemoryExchangeStore } from "./exchange-store"

const INPUT = {
  query: "What is DPR?",
  answer: "Dense passage retrieval [1]",
  sources: [],
  user_id: "anon",
}

describe("createInMemoryExchangeStore", () => {
  test("create assigns a unique id and an ISO timestamp", async () => {
    const store = createInMemoryExchangeStore()

    const first = await store.create(INPUT)
    const second = await store.create(INPUT)

    expect(first.id).not.toBe(second.id)
    // Round-trips through Date parsing, i.e. a valid ISO 8601 string.
    expect(new Date(first.created_at).toISOString()).toBe(first.created_at)
  })

  test("get returns the stored exchange, and undefined for unknown ids", async () => {
    const store = createInMemoryExchangeStore()
    const created = await store.create(INPUT)

    expect(await store.get(created.id)).toEqual(created)
    expect(await store.get("nope")).toBeUndefined()
  })

  test("list returns every stored exchange", async () => {
    const store = createInMemoryExchangeStore()
    const first = await store.create(INPUT)
    const second = await store.create({ ...INPUT, query: "second" })

    expect(await store.list()).toEqual([first, second])
  })
})
