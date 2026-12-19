import { CalculatorId, FinancialEngineError, FinancialPricingPolicy, RoundingMode } from "./contracts.js";
import { assertPostgresBigint, parseQuantity, parseUnsignedInteger, roundRational } from "./decimal.js";

export interface ExactLine {
  lineKey: string;
  description: string;
  quantity: string;
  unit: string;
  unitRateMinor: string;
  numerator: bigint;
  denominator: bigint;
}

function assertExactKeys(value: Record<string, string>, expected: string[]): void {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.values(value).some((item) => typeof item !== "string")) {
    throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Policy parameters must be a string-valued object");
  }
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
    throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Policy parameters contain missing or unsupported keys");
  }
}

function roundLine(line: ExactLine, mode: RoundingMode) {
  const amount = assertPostgresBigint(roundRational(line.numerator, line.denominator, mode), "line amount");
  return { ...line, amountMinor: amount };
}

export function calculatePolicyLine(policy: FinancialPricingPolicy, payload: Record<string, unknown>): ReturnType<typeof roundLine> {
  const p = policy.parameters;
  let line: ExactLine;
  switch (policy.calculatorId as CalculatorId) {
    case "unit_rate.v1": {
      assertExactKeys(p, ["unit", "rateMinorPerUnit"]);
      if (typeof payload.quantity !== "string" || typeof payload.unit !== "string" ||
          p.unit !== "unit" || payload.unit !== p.unit ||
          typeof p.rateMinorPerUnit !== "string") {
        throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Unit-rate policy contains an unsupported unit or invalid evidence fields");
      }
      const quantity = parseQuantity(payload.quantity);
      const rate = parseUnsignedInteger(p.rateMinorPerUnit, "rateMinorPerUnit");
      if (rate <= 0n) throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Unit rate must be positive");
      line = {
        lineKey: "usage",
        description: "Metered usage",
        quantity: payload.quantity,
        unit: payload.unit,
        unitRateMinor: rate.toString(),
        numerator: quantity * rate,
        denominator: 100_000_000n,
      };
      break;
    }
    case "percentage_of_basis.v1": {
      assertExactKeys(p, ["numerator", "denominator"]);
      if (typeof payload.basisMinor !== "string" || typeof p.numerator !== "string" ||
          typeof p.denominator !== "string") {
        throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Percentage policy requires integer basis and rational rate");
      }
      const basis = parseUnsignedInteger(payload.basisMinor, "basisMinor");
      const numerator = parseUnsignedInteger(p.numerator, "numerator");
      const denominator = parseUnsignedInteger(p.denominator, "denominator");
      if (basis <= 0n || numerator <= 0n || denominator <= 0n) {
        throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Percentage inputs must be positive");
      }
      line = {
        lineKey: "percentage",
        description: "Percentage of monetary basis",
        quantity: "1",
        unit: "basis",
        unitRateMinor: basis.toString(),
        numerator: basis * numerator,
        denominator,
      };
      break;
    }
    case "fixed_amount.v1": {
      assertExactKeys(p, ["amountMinor"]);
      if (typeof p.amountMinor !== "string") throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Fixed amount policy requires amountMinor");
      const amount = parseUnsignedInteger(p.amountMinor, "amountMinor");
      if (amount <= 0n) throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Fixed amount must be positive");
      line = {
        lineKey: "fixed",
        description: "Fixed obligation amount",
        quantity: "1",
        unit: "obligation",
        unitRateMinor: amount.toString(),
        numerator: amount,
        denominator: 1n,
      };
      break;
    }
    default:
      throw new FinancialEngineError("CALCULATOR_UNSUPPORTED", "Calculator is not in the closed v1 registry");
  }
  return roundLine(line, policy.roundingMode);
}
