import { describe, expect, it } from "vitest"
import { compareCommits, getABTestRecommendation } from "../live-editor"
import type { EditCommit } from "../live-editor"

describe("LiveEditor", () => {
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
