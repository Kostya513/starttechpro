import { describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

import { checkPrincipalLifecycle } from "./principal-lifecycle"
import type { createServiceClient } from "./supabase-server"

function serviceReturning(data: { state: string } | null, error: unknown = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data, error })
  const eq = vi.fn().mockReturnValue({ maybeSingle })
  const select = vi.fn().mockReturnValue({ eq })
  const from = vi.fn().mockReturnValue({ select })
  return { service: { from }, from, select, eq, maybeSingle }
}

describe("Principal lifecycle server gate", () => {
  it("allows only an active Principal", async () => {
    const mock = serviceReturning({ state: "active" })
    const result = await checkPrincipalLifecycle(
      mock.service as unknown as ReturnType<typeof createServiceClient>,
      "07000000-0000-4000-8000-000000000001"
    )
    expect(result).toEqual({ allowed: true, state: "active" })
    expect(mock.from).toHaveBeenCalledWith("principal_lifecycle")
    expect(mock.eq).toHaveBeenCalledWith("principal_id", "07000000-0000-4000-8000-000000000001")
  })

  it("blocks a Principal with a pending closure request", async () => {
    const mock = serviceReturning({ state: "closure_requested" })
    const result = await checkPrincipalLifecycle(
      mock.service as unknown as ReturnType<typeof createServiceClient>,
      "07000000-0000-4000-8000-000000000001"
    )
    expect(result).toEqual({
      allowed: false,
      status: 403,
      code: "ACCOUNT_CLOSURE_PENDING",
    })
  })

  it("fails closed when the lifecycle record cannot be read", async () => {
    const mock = serviceReturning(null, { code: "PGRST116" })
    const result = await checkPrincipalLifecycle(
      mock.service as unknown as ReturnType<typeof createServiceClient>,
      "07000000-0000-4000-8000-000000000001"
    )
    expect(result).toEqual({
      allowed: false,
      status: 503,
      code: "ACCOUNT_STATE_UNAVAILABLE",
    })
  })
})
