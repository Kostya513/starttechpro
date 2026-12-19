import { DomainError } from "./errors.js";
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export function validateJsonValue(value: unknown, maxDepth = 8, maxNodes = 512): asserts value is JsonValue {
  if (!Number.isSafeInteger(maxDepth) || maxDepth < 0 || !Number.isSafeInteger(maxNodes) || maxNodes < 1) throw new DomainError("INVALID_VALUE", "Invalid JSON payload bounds");
  let nodes = 0;
  const seen = new Set<object>();
  const visit = (item: unknown, depth: number): void => {
    if (++nodes > maxNodes || depth > maxDepth) throw new DomainError("INVALID_VALUE", "JSON payload exceeds bounds");
    if (item === null || typeof item === "string" || typeof item === "boolean") return;
    if (typeof item === "number" && Number.isFinite(item)) return;
    if (typeof item !== "object") throw new DomainError("INVALID_VALUE", "Unsupported JSON value");
    if (seen.has(item)) throw new DomainError("INVALID_VALUE", "Cyclic JSON value");
    if (Object.getPrototypeOf(item) !== Object.prototype && !Array.isArray(item)) throw new DomainError("INVALID_VALUE", "Unsupported JSON object prototype");
    seen.add(item);
    if (Array.isArray(item)) item.forEach(child => visit(child, depth + 1));
    else for (const [key, child] of Object.entries(item)) { if (key === "__proto__") throw new DomainError("INVALID_VALUE", "Unsafe JSON key"); visit(child, depth + 1); }
    seen.delete(item);
  };
  visit(value, 0);
}

/** Return a detached, recursively frozen JSON snapshot without mutating the caller's value. */
export function freezeJsonValue(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return Object.freeze(value.map(child => freezeJsonValue(child))) as unknown as JsonValue;
  if (value !== null && typeof value === "object") {
    const copy = Object.fromEntries(Object.entries(value).map(([key, child]) => [key, freezeJsonValue(child)]));
    return Object.freeze(copy) as unknown as JsonValue;
  }
  return value;
}
