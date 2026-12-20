import { DomainError } from "./errors.js";
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export function validateJsonValue(value: unknown, maxDepth = 8, maxNodes = 512): asserts value is JsonValue {
  if (!Number.isSafeInteger(maxDepth) || maxDepth < 0 || !Number.isSafeInteger(maxNodes) || maxNodes < 1) {
    throw new DomainError("INVALID_VALUE", "Invalid JSON payload bounds");
  }

  let nodes = 0;
  const seen = new Set<object>();

  const visit = (item: unknown, depth: number): void => {
    if (++nodes > maxNodes || depth > maxDepth) {
      throw new DomainError("INVALID_VALUE", "JSON payload exceeds bounds");
    }
    if (item === null || typeof item === "string" || typeof item === "boolean") return;
    if (typeof item === "number" && Number.isFinite(item)) return;
    if (typeof item !== "object") throw new DomainError("INVALID_VALUE", "Unsupported JSON value");
    if (seen.has(item)) throw new DomainError("INVALID_VALUE", "Cyclic JSON value");

    const isArray = Array.isArray(item);
    const prototype = Object.getPrototypeOf(item);
    if (isArray ? prototype !== Array.prototype : prototype !== Object.prototype) {
      throw new DomainError("INVALID_VALUE", "Unsupported JSON value prototype");
    }

    seen.add(item);
    if (isArray) {
      const array = item as unknown[];
      if (array.length > maxNodes) throw new DomainError("INVALID_VALUE", "JSON payload exceeds bounds");
      const keys = Reflect.ownKeys(array);
      if (keys.length !== array.length + 1 || !keys.includes("length")) {
        throw new DomainError("INVALID_VALUE", "JSON arrays must be dense and contain no extra properties");
      }
      for (const key of keys) {
        if (key === "length") continue;
        if (typeof key !== "string" || !/^(0|[1-9]\d*)$/.test(key)) {
          throw new DomainError("INVALID_VALUE", "Invalid JSON array property");
        }
        const index = Number(key);
        if (!Number.isSafeInteger(index) || index >= array.length || String(index) !== key) {
          throw new DomainError("INVALID_VALUE", "Invalid JSON array index");
        }
        const descriptor = Object.getOwnPropertyDescriptor(array, key);
        if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
          throw new DomainError("INVALID_VALUE", "JSON array entries must be enumerable data properties");
        }
        visit(descriptor.value, depth + 1);
      }
    } else {
      const record = item as Record<string, unknown>;
      const keys = Reflect.ownKeys(record);
      if (keys.length > maxNodes) throw new DomainError("INVALID_VALUE", "JSON payload exceeds bounds");
      for (const key of keys) {
        if (typeof key !== "string") throw new DomainError("INVALID_VALUE", "JSON objects cannot contain symbol keys");
        if (key === "__proto__") throw new DomainError("INVALID_VALUE", "Unsafe JSON key");
        const descriptor = Object.getOwnPropertyDescriptor(record, key);
        if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
          throw new DomainError("INVALID_VALUE", "JSON object fields must be enumerable data properties");
        }
        visit(descriptor.value, depth + 1);
      }
    }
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
