import { beforeEach, describe, expect, it, vi } from "vitest"
import { assertPrincipalActive, assertProjectPrincipalActive } from "../principal-lifecycle"
import { createServiceClient } from "../supabase"

vi.mock("../supabase", () => ({ createServiceClient: vi.fn() }))

function queryResult(data: unknown) {
  const query: Record<string, unknown> = {}
  query.select = vi.fn(() => query)
  query.eq = vi.fn(() => query)
  query.maybeSingle = vi.fn().mockResolvedValue({ data, error: null })
  return query
}

describe("Principal lifecycle guards", () => {
  beforeEach(() => vi.mocked(createServiceClient).mockReset())

  it("allows an active Principal", async () => {
    vi.mocked(createServiceClient).mockReturnValue({
      from: vi.fn(() => queryResult({ state: "active" })),
    } as never)
    await expect(assertPrincipalActive("principal-1")).resolves.toBeUndefined()
  })

  it("fails closed when lifecycle state is missing", async () => {
    vi.mocked(createServiceClient).mockReturnValue({
      from: vi.fn(() => queryResult(null)),
    } as never)
    await expect(assertPrincipalActive("principal-1")).rejects.toThrow("unavailable")
  })

  it("resolves project ownership and blocks a closing owner", async () => {
    const from = vi.fn((table: string) => queryResult(
      table === "projects" ? { user_id: "owner-1" } : { state: "closure_requested" },
    ))
    vi.mocked(createServiceClient).mockReturnValue({ from } as never)

    await expect(assertProjectPrincipalActive("project-1")).rejects.toThrow("not active")
    expect(from).toHaveBeenNthCalledWith(1, "projects")
    expect(from).toHaveBeenNthCalledWith(2, "principal_lifecycle")
  })

  it("does not trust a mismatched caller-supplied owner", async () => {
    const from = vi.fn(() => queryResult({ user_id: "real-owner" }))
    vi.mocked(createServiceClient).mockReturnValue({ from } as never)

    await expect(assertProjectPrincipalActive("project-1", "attacker")).rejects.toThrow("does not belong")
    expect(from).toHaveBeenCalledTimes(1)
  })
})
