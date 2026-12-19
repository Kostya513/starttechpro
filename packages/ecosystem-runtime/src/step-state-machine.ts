import { DomainError } from "./errors.js";
import { freezeExecutionPlanSnapshot, validateExecutionPlan, type ExecutionPlan, type StepStatus } from "./execution-plan.js";
import type { StepId } from "./primitives.js";
const allowed: Record<StepStatus, readonly StepStatus[]> = {
 pending:["ready","cancelled","skipped"],ready:["awaiting_approval","queued","cancelled","skipped"],awaiting_approval:["queued","cancelled"],queued:["running","cancelled"],running:["waiting","verifying","failed","cancelled"],waiting:["queued","running","cancelled","failed"],verifying:["succeeded","failed","cancelled"],succeeded:[],failed:[],skipped:[],cancelled:[]
};
export function transitionStep(plan:ExecutionPlan,stepId:StepId,to:StepStatus,approvalVerified=false):ExecutionPlan {
 validateExecutionPlan(plan);
 if(!plan.activatedAt) throw new DomainError("INVALID_PLAN","Steps can only transition within an activated Plan");
 const step=plan.steps.find(candidate=>candidate.id===stepId);
 if(!step) throw new DomainError("INVALID_PLAN","Step does not belong to this Plan");
 if(!allowed[step.status].includes(to)) throw new DomainError("INVALID_TRANSITION",`Cannot transition Step ${step.status} to ${to}`);
 if(step.status==="awaiting_approval"&&to==="queued"&&approvalVerified!==true) throw new DomainError("APPROVAL_REQUIRED","Step cannot be queued until its required approval is verified");
 if(to==="ready"||to==="queued"||to==="running") for(const dep of step.dependsOn){
  const prerequisite=plan.steps.find(candidate=>candidate.id===dep);
  if(!prerequisite||prerequisite.status!=="succeeded") throw new DomainError("STEP_NOT_READY","Step dependencies are not satisfied");
 }
 const steps=plan.steps.map(candidate=>candidate.id===stepId?Object.freeze({...candidate,status:to}):candidate);
 return freezeExecutionPlanSnapshot({...plan,steps:Object.freeze(steps)});
}
