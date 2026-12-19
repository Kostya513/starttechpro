import { DomainError } from "./errors.js";
import type { PlanStep } from "./execution-plan.js";
import type { TaskStatus } from "./task.js";
export interface OutcomeEvidence { readonly postconditionsVerified: Readonly<Record<string,boolean>>; readonly reconciliationVerified?:boolean; }
function postconditionVerified(evidence:OutcomeEvidence,key:string):boolean {
 const map=evidence?.postconditionsVerified;
 return !!map&&typeof map==="object"&&(Object.getPrototypeOf(map)===Object.prototype||Object.getPrototypeOf(map)===null)&&Object.prototype.hasOwnProperty.call(map,key)&&map[key]===true;
}
export function evaluateTaskOutcome(steps:readonly PlanStep[],evidence:OutcomeEvidence):Extract<TaskStatus,"succeeded"|"partially_succeeded"|"failed"> {
 if(!steps.length||!evidence||typeof evidence!=="object") throw new DomainError("PREMATURE_SUCCESS","Task outcome requires Steps and verification evidence");
 const required=steps.filter(s=>s.required);
 const requiredComplete=required.length>0&&required.every(s=>s.status==="succeeded"&&s.postconditions.length>0&&s.postconditions.every(p=>postconditionVerified(evidence,p)));
 const optionalOnlyComplete=required.length===0&&steps.every(s=>s.status==="succeeded"&&s.postconditions.every(p=>postconditionVerified(evidence,p)));
 if(requiredComplete||optionalOnlyComplete) return "succeeded";
 const someWork=steps.some(s=>s.status==="succeeded");
 if(someWork&&evidence.reconciliationVerified===true) return "partially_succeeded";
 if(steps.some(s=>s.status==="failed")&&!someWork) return "failed";
 throw new DomainError("PREMATURE_SUCCESS","Required Steps and postconditions are not fully verified");
}
