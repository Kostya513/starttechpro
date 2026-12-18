const MINOR_UNITS_PER_RUBLE = 100

export function formatYooKassaAmount(amountMinorUnits: number): string {
  if (!Number.isSafeInteger(amountMinorUnits) || amountMinorUnits <= 0) {
    throw new Error("Amount must be a positive safe integer in minor currency units")
  }

  return (amountMinorUnits / MINOR_UNITS_PER_RUBLE).toFixed(2)
}

export function parseYooKassaAmount(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null

  const normalized = String(value).trim()
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized)
  if (!match) return null

  try {
    const whole = BigInt(match[1])
    const fraction = BigInt((match[2] || "").padEnd(2, "0"))
    const minorUnits = whole * BigInt(MINOR_UNITS_PER_RUBLE) + fraction

    if (minorUnits <= BigInt(0) || minorUnits > BigInt(Number.MAX_SAFE_INTEGER)) return null
    return Number(minorUnits)
  } catch {
    return null
  }
}

export function isValidPaymentIdempotencyKey(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{16,64}$/.test(value)
}

/**
 * A full refund is one operation returning the entire original payment.
 * The final installment of several partial refunds is still a partial refund
 * and therefore still requires its own fiscal receipt data.
 */
export function isFullPaymentRefund(refundAmountMinorUnits: number, originalAmountMinorUnits: number): boolean {
  return Number.isSafeInteger(refundAmountMinorUnits) &&
    Number.isSafeInteger(originalAmountMinorUnits) &&
    refundAmountMinorUnits > 0 &&
    originalAmountMinorUnits > 0 &&
    refundAmountMinorUnits === originalAmountMinorUnits
}
