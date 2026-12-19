import { DomainError } from "./errors.js";
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export function validateJsonValue(value: unknown, maxDepth = 8, maxNodes = 512): asserts value is JsonValue {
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
