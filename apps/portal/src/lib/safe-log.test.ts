import { afterEach, describe, expect, it, vi } from "vitest"
import { logSafeError } from "./safe-log"

describe("privacy-safe error logging", () => {
  afterEach(() => vi.restoreAllMocks())

  it("logs only a bounded error code and correlation ID, never the provider message", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const correlationId = logSafeError("payment operation", {
      code: "PGRST116",
      message: "customer@example.com provider-secret raw-response",
      details: "sensitive payload",
    })

    expect(correlationId).toMatch(/^[0-9a-f-]{36}$/i)
    expect(spy).toHaveBeenCalledWith("[payment operation]", {
      correlationId,
      errorCode: "PGRST116",
    })
    expect(JSON.stringify(spy.mock.calls)).not.toContain("customer@example.com")
    expect(JSON.stringify(spy.mock.calls)).not.toContain("provider-secret")
    expect(JSON.stringify(spy.mock.calls)).not.toContain("sensitive payload")
  })

  it("does not trust an unbounded or malformed provider error code", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logSafeError("provider", { code: "bad code", message: "do not log" }, 502)
    expect(spy.mock.calls[0][1]).toMatchObject({ errorCode: "UNKNOWN", providerStatus: 502 })
    expect(JSON.stringify(spy.mock.calls)).not.toContain("do not log")
  })
})
