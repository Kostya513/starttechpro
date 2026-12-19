import { FinancialEngineError, POSTGRES_BIGINT_MAX, QUANTITY_SCALE } from "./contracts.js";

const DECIMAL_PATTERN = /^(0|[1-9]\d*)(?:\.(\d{1,8}))?$/;
const INTEGER_PATTERN = /^(0|[1-9]\d*)$/;
const POSTGRES_NUMERIC_24_8_MAX_SCALED = 10n ** 24n - 1n;

export function parseUnsignedInteger(value: string, field = "integer"): bigint {
  if (typeof value !== "string" || !INTEGER_PATTERN.test(value)) {
    throw new FinancialEngineError("INVALID_DECIMAL", field + " must be a canonical unsigned integer string");
  }
  return BigInt(value);
}

export function parseQuantity(value: string): bigint {
  if (typeof value !== "string") {
    throw new FinancialEngineError("INVALID_DECIMAL", "Quantity must be a decimal string");
  }
  const match = DECIMAL_PATTERN.exec(value);
  if (!match) throw new FinancialEngineError("INVALID_DECIMAL", "Quantity must be canonical with at most 8 fractional digits");
  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? "").padEnd(8, "0") || "0");
  const scaled = whole * QUANTITY_SCALE + fraction;
  if (scaled <= 0n) throw new FinancialEngineError("INVALID_DECIMAL", "Quantity must be positive");
  if (scaled > POSTGRES_NUMERIC_24_8_MAX_SCALED) {
    throw new FinancialEngineError("NUMERIC_OVERFLOW", "Quantity exceeds PostgreSQL numeric(24,8)");
  }
  return scaled;
}

export function formatQuantity(scaled: bigint): string {
  if (scaled < 0n || scaled > POSTGRES_NUMERIC_24_8_MAX_SCALED) {
    throw new FinancialEngineError("INVALID_DECIMAL", "Quantity is outside PostgreSQL numeric(24,8)");
  }
  const whole = scaled / QUANTITY_SCALE;
  const fraction = (scaled % QUANTITY_SCALE).toString().padStart(8, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}

export function assertPostgresBigint(value: bigint, field = "amount"): bigint {
  if (value < 0n || value > POSTGRES_BIGINT_MAX) {
    throw new FinancialEngineError("NUMERIC_OVERFLOW", field + " exceeds the non-negative PostgreSQL bigint boundary");
  }
  return value;
}

export function roundRational(numerator: bigint, denominator: bigint, mode: "HALF_UP" | "HALF_EVEN" | "DOWN" | "UP"): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Only non-negative values and positive denominators are supported");
  }
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n || mode === "DOWN") return quotient;
  if (mode === "UP") return quotient + 1n;
  const doubled = remainder * 2n;
  if (doubled > denominator) return quotient + 1n;
  if (doubled < denominator) return quotient;
  if (mode === "HALF_UP") return quotient + 1n;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}
