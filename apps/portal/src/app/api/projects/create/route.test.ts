import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  createServerSupabase: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
}))

vi.mock("../../../../lib/supabase-server", () => ({
  createServerSupabase: mocks.createServerSupabase,
}))

import { POST } from "./route"

describe("POST /api/projects/create", () => {
  beforeEach(() => {
    mocks.getUser.mockReset()
    mocks.from.mockReset()
    mocks.createServerSupabase.mockReset()
    mocks.createServerSupabase.mockResolvedValue({
      auth: { getUser: mocks.getUser },
      from: mocks.from,
    })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("rejects unauthenticated requests", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: "not authenticated" } })

    const response = await POST()

    expect(response.status).toBe(401)
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it("fails closed for authenticated users without creating a project row", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "principal-1" } }, error: null })

    const response = await POST()
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.code).toBe("PROVISIONING_UNAVAILABLE")
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it("does not let the legacy development mock flag create an orphan project", async () => {
    vi.stubEnv("NODE_ENV", "development")
    vi.stubEnv("ALLOW_MOCK_PROVISIONING", "true")
    mocks.getUser.mockResolvedValue({ data: { user: { id: "principal-1" } }, error: null })

    const response = await POST()
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.code).toBe("PROVISIONING_UNAVAILABLE")
    expect(mocks.from).not.toHaveBeenCalled()
  })
})
