import { describe, expect, it } from "vitest"
import {
  formatYooKassaAmount,
  isValidPaymentIdempotencyKey,
  parseYooKassaAmount,
} from "./yookassa-money"

describe("YooKassa monetary units", () => {
  it("formats integer minor units as a two-decimal RUB amount", () => {
    expect(formatYooKassaAmount(990000)).toBe("9900.00")
    expect(formatYooKassaAmount(1)).toBe("0.01")
  })

  it("parses provider decimal strings without floating-point rounding", () => {
    expect(parseYooKassaAmount("9900.00")).toBe(990000)
    expect(parseYooKassaAmount("0.01")).toBe(1)
    expect(parseYooKassaAmount("10.5")).toBe(1050)
  })

  it("rejects malformed, zero and unsafe provider amounts", () => {
    expect(parseYooKassaAmount("0.00")).toBeNull()
    expect(parseYooKassaAmount("1.001")).toBeNull()
    expect(parseYooKassaAmount("1,00")).toBeNull()
    expect(parseYooKassaAmount("9007199254740992.00")).toBeNull()
    expect(parseYooKassaAmount(null)).toBeNull()
  })

  it("requires a stable, bounded idempotency key", () => {
    expect(isValidPaymentIdempotencyKey("request_123456789")).toBe(true)
    expect(isValidPaymentIdempotencyKey("short")).toBe(false)
    expect(isValidPaymentIdempotencyKey("contains spaces 123")).toBe(false)
    expect(isValidPaymentIdempotencyKey("x".repeat(65))).toBe(false)
  })
})
