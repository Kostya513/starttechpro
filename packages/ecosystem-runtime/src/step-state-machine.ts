import { DomainError } from "./errors.js";
import type { PlanStep, StepStatus } from "./execution-plan.js";
const allowed: Record<StepStatus, readonly StepStatus[]> = {
 pending:["ready","cancelled","skipped"],ready:["awaiting_approval","queued","cancelled","skipped"],awaiting_approval:["queued","cancelled"],queued:["running","cancelled"],running:["waiting","verifying","failed","cancelled"],waiting:["queued","running","cancelled","failed"],verifying:["succeeded","failed","cancelled"],succeeded:[],failed:[],skipped:[],cancelled:[]
};
export function transitionStep(step: PlanStep,to:StepStatus,dependencies:readonly PlanStep[],approvalVerified=false):PlanStep {
 if(!allowed[step.status].includes(to)) throw new DomainError("INVALID_TRANSITION",`Cannot transition Step ${step.status} to ${to}`);
 if(step.status==="awaiting_approval"&&to==="queued"&&approvalVerified!==true) throw new DomainError("APPROVAL_REQUIRED","Step cannot be queued until its required approval is verified");
 if(to==="ready"||to==="queued"||to==="running") for(const dep of step.dependsOn){const prerequisite=dependencies.find(s=>s.id===dep);if(!prerequisite||prerequisite.status!=="succeeded")throw new DomainError("STEP_NOT_READY","Step dependencies are not satisfied");}
 return Object.freeze({...step,status:to});
}
