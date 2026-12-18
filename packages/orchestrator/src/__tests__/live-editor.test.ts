import { beforeEach, describe, expect, it, vi } from "vitest"
import { compareCommits, createCommit, getABTestRecommendation } from "../live-editor"
import type { EditCommit } from "../live-editor"
import { createServiceClient } from "../supabase"

vi.mock("../supabase", () => ({
  createServiceClient: vi.fn(),
}))

describe("LiveEditor", () => {
  beforeEach(() => {
    vi.mocked(createServiceClient).mockReset()
  })

  describe("createCommit version allocation", () => {
    const params = {
      projectId: "11111111-1111-4111-8111-111111111111",
      title: "Test version",
      description: "Version allocation regression",
      files: [],
      ragContext: { userRequest: "test", aiRationale: "test", relevantHistory: [] },
    }

    it("fails closed when the version RPC returns an error", async () => {
      const rpc = vi.fn().mockResolvedValue({
        data: null,
        error: { message: "permission denied" },
      })
      const insert = vi.fn()
      vi.mocked(createServiceClient).mockReturnValue({
        rpc,
        from: vi.fn(() => ({ insert })),
      } as never)

      await expect(createCommit(params)).rejects.toThrow("RPC get_next_version_number returned an error")
      expect(rpc).toHaveBeenCalledWith("get_next_version_number", { p_project_id: params.projectId })
      expect(insert).not.toHaveBeenCalled()
    })

    it("fails closed when the version RPC returns null or an invalid number", async () => {
      for (const invalidValue of [null, 0, -1, 1.5, Number.NaN, "2"]) {
        const rpc = vi.fn().mockResolvedValue({ data: invalidValue, error: null })
        const insert = vi.fn()
        vi.mocked(createServiceClient).mockReturnValue({
          rpc,
          from: vi.fn(() => ({ insert })),
        } as never)

        await expect(createCommit(params)).rejects.toThrow("RPC get_next_version_number returned an invalid version number")
        expect(insert).not.toHaveBeenCalled()
      }
    })

    it("uses a valid allocated version number for the insert", async () => {
      const rpc = vi.fn().mockResolvedValue({ data: 7, error: null })
      const row = {
        id: "version-7",
        project_id: params.projectId,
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
      const single = vi.fn().mockResolvedValue({ data: row, error: null })
      const select = vi.fn(() => ({ single }))
      const insert = vi.fn(() => ({ select }))
      vi.mocked(createServiceClient).mockReturnValue({
        rpc,
        from: vi.fn(() => ({ insert })),
      } as never)

      const result = await createCommit(params)

      expect(result.id).toBe("version-7")
      expect(insert).toHaveBeenCalledWith(expect.objectContaining({ version_number: 7 }))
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
