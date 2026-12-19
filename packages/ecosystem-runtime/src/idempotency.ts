import { DomainError } from "./errors.js";
import { identifier } from "./primitives.js";
import type { AccountId, IdempotencyKey, PrincipalId } from "./primitives.js";

/** Storage-free idempotency contract. Persistence and uniqueness belong to WP-17.2. */
export interface IdempotencyIdentity {
  readonly accountId: AccountId;
  readonly principalId: PrincipalId;
  readonly key: IdempotencyKey;
  readonly requestDigest: string;
}

export type IdempotencyDisposition = "new" | "replay";

function validateIdentity(value: IdempotencyIdentity, label: string): void {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError("INVALID_VALUE", `${label} idempotency identity must be an object`);
  }

  const expectedKeys = ["accountId", "key", "principalId", "requestDigest"];
  const ownKeys = Reflect.ownKeys(value);
  if (
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  ) {
    throw new DomainError("INVALID_VALUE", `${label} idempotency identity must be a plain object`);
  }
  if (
    ownKeys.length !== expectedKeys.length ||
    ownKeys.some((key) => typeof key !== "string" || !expectedKeys.includes(key))
  ) {
    throw new DomainError("INVALID_VALUE", `${label} idempotency identity has an invalid shape`);
  }

  for (const key of expectedKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
      throw new DomainError("INVALID_VALUE", `${label} idempotency identity fields must be enumerable data properties`);
    }
  }

  try {
    identifier(value.accountId, "AccountId");
    identifier(value.principalId, "PrincipalId");
    identifier(value.key, "IdempotencyKey");
  } catch {
    throw new DomainError("INVALID_VALUE", `${label} idempotency identity contains an invalid identifier`);
  }

  if (typeof value.requestDigest !== "string" || !/^[a-f0-9]{32,128}$/i.test(value.requestDigest)) {
    throw new DomainError("INVALID_VALUE", `${label} request digest must be a hex digest`);
  }
}

/** Same scoped key and digest is a replay; the same scoped key with a new digest is a conflict. */
export function classifyIdempotencyRequest(
  candidate: IdempotencyIdentity,
  existing?: IdempotencyIdentity
): IdempotencyDisposition {
  validateIdentity(candidate, "Candidate");
  if (existing === undefined) return "new";
  validateIdentity(existing, "Existing");

  if (
    candidate.accountId !== existing.accountId ||
    candidate.principalId !== existing.principalId ||
    candidate.key !== existing.key
  ) return "new";
  if (candidate.requestDigest.toLowerCase() !== existing.requestDigest.toLowerCase()) {
    throw new DomainError("IDEMPOTENCY_CONFLICT", "Idempotency key was reused with a different request digest");
  }
  return "replay";
}
