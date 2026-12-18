import { beforeEach, describe, expect, it, vi } from "vitest"
import { deductFromWallet, processWhiteLabelRoyalty } from "../billing"
import { createServiceClient } from "../supabase"

vi.mock("../supabase", () => ({ createServiceClient: vi.fn() }))

function makeService(state: string) {
  const from = vi.fn((table: string) => {
    const query: Record<string, unknown> = {}
    query.select = vi.fn(() => query)
    query.eq = vi.fn(() => query)
    query.maybeSingle = vi.fn().mockResolvedValue({
      data: table === "principal_lifecycle" ? { state } : null,
      error: null,
    })
    query.single = vi.fn().mockResolvedValue({
      data: table === "white_label_licenses" ? { royalty_rate: 10 } : null,
      error: null,
    })
    return query
  })
  const rpc = vi.fn().mockResolvedValue({
    data: { success: true, new_balance: 900, transaction_id: "tx-1", error_message: null },
    error: null,
  })
  return { from, rpc }
}

describe("Billing Principal lifecycle policy", () => {
  beforeEach(() => vi.mocked(createServiceClient).mockReset())

  it("blocks a new user-initiated debit while closure is pending", async () => {
    const service = makeService("closure_requested")
    vi.mocked(createServiceClient).mockReturnValue(service as never)

    const result = await deductFromWallet({
      userId: "principal-1",
      type: "infrastructure_purchase",
      amount: 100,
      currency: "RUB",
      description: "new user purchase",
    })

    expect(result.success).toBe(false)
    expect(service.rpc).not.toHaveBeenCalled()
  })

  it("allows an ordinary debit only for an active Principal", async () => {
    const service = makeService("active")
    vi.mocked(createServiceClient).mockReturnValue(service as never)

    const result = await deductFromWallet({
      userId: "principal-1",
      type: "infrastructure_purchase",
      amount: 100,
      currency: "RUB",
      description: "new user purchase",
    })

    expect(result.success).toBe(true)
    expect(service.rpc).toHaveBeenCalledWith("deduct_wallet_atomic", expect.objectContaining({
      p_user_id: "principal-1",
    }))
  })

  it("uses the narrow idempotent obligation RPC for accrued White Label royalty", async () => {
    const service = makeService("closure_requested")
    vi.mocked(createServiceClient).mockReturnValue(service as never)

    const result = await processWhiteLabelRoyalty("principal-1", 1000, "royalty-invoice-2026-12")

    expect(result.success).toBe(true)
    expect(service.rpc).toHaveBeenCalledWith("deduct_wallet_obligation_atomic", expect.objectContaining({
      p_user_id: "principal-1",
      p_type: "royalty_deduction",
      p_metadata: expect.objectContaining({ idempotencyKey: "royalty-invoice-2026-12" }),
    }))
  })
})
