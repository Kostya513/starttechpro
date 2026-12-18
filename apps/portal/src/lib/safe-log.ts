import { randomUUID } from "crypto"

function getSafeErrorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code
    if (typeof code === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(code)) return code
  }
  if (error instanceof Error && /^[A-Za-z0-9_.-]{1,40}$/.test(error.name)) return error.name
  return "UNKNOWN"
}

/**
 * Log only a bounded error category and non-sensitive numeric status.
 * Never pass provider response bodies, request payloads, identifiers or secrets.
 */
export function logSafeError(scope: string, error?: unknown, providerStatus?: number): string {
  const correlationId = randomUUID()
  console.error(`[${scope}]`, {
    correlationId,
    errorCode: getSafeErrorCode(error),
    ...(Number.isInteger(providerStatus) && providerStatus! >= 100 && providerStatus! <= 599
      ? { providerStatus }
      : {}),
  })
  return correlationId
}
