import { DomainError } from "./errors.js";
import type { AccountId, IdempotencyKey, PrincipalId } from "./primitives.js";

/** Storage-free idempotency contract. Persistence and uniqueness belong to WP-17.2. */
export interface IdempotencyIdentity {
  readonly accountId: AccountId;
  readonly principalId: PrincipalId;
  readonly key: IdempotencyKey;
  readonly requestDigest: string;
}

export type IdempotencyDisposition = "new" | "replay";

/** Same scoped key and digest is a replay; the same scoped key with a new digest is a conflict. */
export function classifyIdempotencyRequest(
  candidate: IdempotencyIdentity,
  existing?: IdempotencyIdentity
): IdempotencyDisposition {
  if (!/^[a-f0-9]{32,128}$/i.test(candidate.requestDigest)) {
    throw new DomainError("INVALID_VALUE", "Request digest must be a hex digest");
  }
  if (!existing) return "new";
  if (
    candidate.accountId !== existing.accountId ||
    candidate.principalId !== existing.principalId ||
    candidate.key !== existing.key
  ) return "new";
  if (candidate.requestDigest !== existing.requestDigest) {
    throw new DomainError("IDEMPOTENCY_CONFLICT", "Idempotency key was reused with a different request digest");
  }
  return "replay";
}
