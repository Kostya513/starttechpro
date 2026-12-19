import { DomainError } from "./errors.js";
import type { PlanStep } from "./execution-plan.js";
import type { TaskStatus } from "./task.js";
export interface OutcomeEvidence { readonly postconditionsVerified: Readonly<Record<string,boolean>>; readonly reconciliationVerified?:boolean; }
export function evaluateTaskOutcome(steps:readonly PlanStep[],evidence:OutcomeEvidence):Extract<TaskStatus,"succeeded"|"partially_succeeded"|"failed"> {
 if(!steps.length) throw new DomainError("PREMATURE_SUCCESS","No execution steps supplied");
 const required=steps.filter(s=>s.required);
 const requiredComplete=required.length>0&&required.every(s=>s.status==="succeeded"&&s.postconditions.length>0&&s.postconditions.every(p=>evidence.postconditionsVerified[p]===true));
 const optionalOnlyComplete=required.length===0&&steps.every(s=>s.status==="succeeded"&&s.postconditions.every(p=>evidence.postconditionsVerified[p]===true));
 if(requiredComplete||optionalOnlyComplete) return "succeeded";
 const someWork=steps.some(s=>s.status==="succeeded");
 if(someWork&&evidence.reconciliationVerified===true) return "partially_succeeded";
 if(steps.some(s=>s.status==="failed")&&!someWork) return "failed";
 throw new DomainError("PREMATURE_SUCCESS","Required Steps and postconditions are not fully verified");
}
