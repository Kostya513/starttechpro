import { beforeEach, describe, expect, it, vi } from "vitest"
import { compareCommits, createCommit, getABTestRecommendation } from "../live-editor"
import type { EditCommit } from "../live-editor"
import { createServiceClient } from "../supabase"

vi.mock("../supabase", () => ({
  createServiceClient: vi.fn(),
}))

function lifecycleLookup(state = "active") {
  return (table: string) => {
    const query: Record<string, unknown> = {}
    query.select = vi.fn(() => query)
    query.eq = vi.fn(() => query)
    query.maybeSingle = vi.fn().mockResolvedValue({
      data: table === "projects" ? { user_id: "project-owner" } : { state },
      error: null,
    })
    return query
  }
}

describe("LiveEditor", () => {
  beforeEach(() => {
    vi.mocked(createServiceClient).mockReset()
  })

  describe("createCommit atomic version creation", () => {
    const params = {
      projectId: "11111111-1111-4111-8111-111111111111",
      title: "Test version",
      description: "Atomic version creation regression",
      files: [],
      ragContext: { userRequest: "test", aiRationale: "test", relevantHistory: [] },
      idempotencyKey: "22222222-2222-4222-8222-222222222222",
    }

    const row = {
      id: "version-7",
      project_id: params.projectId,
      version_number: 7,
      parent_version_id: null,
      branch: "main",
      author: "user",
      created_at: "2026-12-18T00:00:00.000Z",
      title: params.title,
      description: params.description,
      files: [],
      rag_context: params.ragContext,
      status: "draft",
    }

    it("uses one atomic RPC and passes the stable idempotency key", async () => {
      const single = vi.fn().mockResolvedValue({ data: row, error: null })
      const rpc = vi.fn(() => ({ single }))
      vi.mocked(createServiceClient).mockReturnValue({ from: vi.fn(lifecycleLookup()), rpc } as never)

      const result = await createCommit(params)

      expect(result.id).toBe("version-7")
      expect(rpc).toHaveBeenCalledTimes(1)
      expect(rpc).toHaveBeenCalledWith("create_project_version", expect.objectContaining({
        p_project_id: params.projectId,
        p_idempotency_key: params.idempotencyKey,
        p_title: params.title,
        p_status: "draft",
      }))
    })

    it("blocks version creation when the owning Principal is closing", async () => {
      const rpc = vi.fn()
      vi.mocked(createServiceClient).mockReturnValue({
        from: vi.fn(lifecycleLookup("closure_requested")),
        rpc,
      } as never)

      await expect(createCommit(params)).rejects.toThrow("Principal is not active")
      expect(rpc).not.toHaveBeenCalled()
    })

    it("does not fall back to a separate insert when the atomic RPC fails", async () => {
      const single = vi.fn().mockResolvedValue({
        data: null,
        error: { message: "permission denied" },
      })
      const rpc = vi.fn(() => ({ single }))
      const from = vi.fn(lifecycleLookup())
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as never)

      await expect(createCommit(params)).rejects.toThrow("Не удалось атомарно создать версию проекта")
      expect(rpc).toHaveBeenCalledTimes(1)
      expect(from).toHaveBeenNthCalledWith(1, "projects")
      expect(from).toHaveBeenNthCalledWith(2, "principal_lifecycle")
      expect(from).toHaveBeenCalledTimes(2)
    })

    it("rejects an invalid RPC result", async () => {
      const single = vi.fn().mockResolvedValue({ data: null, error: null })
      const rpc = vi.fn(() => ({ single }))
      vi.mocked(createServiceClient).mockReturnValue({ from: vi.fn(lifecycleLookup()), rpc } as never)

      await expect(createCommit(params)).rejects.toThrow("RPC create_project_version returned an invalid version row")
    })
  })
  const baseCommit: EditCommit = {
    id: "1",
    projectId: "proj_123",
    parentId: null,
    branch: "main",
    author: "user",
    timestamp: new Date().toISOString(),
    title: "Base",
    description: "",
    files: [
      { path: "a.ts", type: "create", diff: "", content: "a" },
      { path: "b.ts", type: "create", diff: "", content: "b" },
    ],
    ragContext: { userRequest: "", aiRationale: "", relevantHistory: [] },
    status: "merged",
  }

  describe("compareCommits", () => {
    it("finds added files", () => {
      const nextCommit: EditCommit = {
        ...baseCommit,
        id: "2",
        files: [...baseCommit.files, { path: "c.ts", type: "create", diff: "+c", content: "c" }],
      }

      const added = compareCommits(baseCommit, nextCommit).filter((change) => change.type === "added")
      expect(added).toHaveLength(1)
      expect(added[0].file).toBe("c.ts")
    })

    it("finds removed files", () => {
      const nextCommit: EditCommit = { ...baseCommit, id: "2", files: baseCommit.files.slice(0, 1) }
      const removed = compareCommits(baseCommit, nextCommit).filter((change) => change.type === "removed")
      expect(removed).toHaveLength(1)
      expect(removed[0].file).toBe("b.ts")
    })

    it("finds modified files", () => {
      const nextCommit: EditCommit = {
        ...baseCommit,
        id: "2",
        files: [{ ...baseCommit.files[0], content: "modified" }, baseCommit.files[1]],
      }
      const modified = compareCommits(baseCommit, nextCommit).filter((change) => change.type === "modified")
      expect(modified).toHaveLength(1)
      expect(modified[0].file).toBe("a.ts")
    })
  })

  describe("getABTestRecommendation", () => {
    it("returns no fabricated winner in production", () => {
      const originalNodeEnv = process.env.NODE_ENV
      process.env.NODE_ENV = "production"
      try {
        const recommendation = getABTestRecommendation("test_123")
        expect(recommendation.winner).toBeNull()
        expect(recommendation.confidence).toBe(0)
        expect(recommendation.metrics).toEqual({})
      } finally {
        process.env.NODE_ENV = originalNodeEnv
      }
    })
  })
})
