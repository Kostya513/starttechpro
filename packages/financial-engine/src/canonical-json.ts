import { createHash } from "node:crypto";
import { FinancialEngineError } from "./contracts.js";

function normalize(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new FinancialEngineError("INVALID_REQUEST", "Canonical JSON forbids non-integer or unsafe numbers");
    return value;
  }
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(normalize);
  if (typeof value === "object") {
    const source = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] === undefined) throw new FinancialEngineError("INVALID_REQUEST", "Canonical JSON forbids undefined values");
      output[key] = normalize(source[key]);
    }
    return output;
  }
  throw new FinancialEngineError("INVALID_REQUEST", "Unsupported value in canonical JSON");
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalize(value));
}

export function sha256Canonical(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value), "utf8").digest("hex");
}
