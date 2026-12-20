import { describe,it,expect } from "vitest";
import { validateJsonValue, validateExecutionPlan, identifier,timestamp,createTask,createTaskWithEventIntent,createTaskCreatedEventIntent,createTaskTransitionEventIntent,createTaskPlanActivatedEventIntent,transitionTaskWithEventIntent,transitionTask,activateTaskPlan,activateTaskPlanWithEventIntent,TASK_STATES,TERMINAL_TASK_STATES,allowedTaskTransitions,createExecutionPlan,activateExecutionPlan,validatePlanGraph,transitionStep,recordAttempt,validateAttemptConsistency,transitionAttempt,validateTaskEvent,validateTaskEventIntent,evaluateTaskOutcome,classifyIdempotencyRequest,validateTaskAggregate,assertTaskScopeUnchanged,DomainError } from "../index.js";
const ts=timestamp("2026-12-19T10:00:00Z");
const id=<T extends string>(s:string,n:T)=>identifier(s,n);
const scope=()=>({id:id("task-1","TaskId"),principalId:id("p-1","PrincipalId"),accountId:id("a-1","AccountId"),createdAt:ts,requestDigest:"a".repeat(64)});
const task=()=>createTask(scope());
const requiredStep:any={id:"s1",key:"required",required:true,dependsOn:[],postconditions:["proof"],status:"succeeded"};
const event:any={id:"e-1",taskId:"task-1",sequence:1,type:"task.created",schemaVersion:1,actorType:"system",actorReference:"runtime",occurredAt:ts,recordedAt:ts,correlationId:"c-1",payload:{accountId:"a-1",workspaceId:null,projectId:null,requestDigest:"a".repeat(64),requestReference:null,status:"requested"},classification:"internal",aggregateRevision:0};
const plan=(version=1,planId="plan-1")=>createExecutionPlan({id:id(planId,"PlanId"),taskId:id("task-1","TaskId"),version:version as any,schemaVersion:1,createdAt:ts,steps:[{...requiredStep,id:id("step-1","StepId"),status:"pending"}],provenanceDigest:"c".repeat(64)});
const actor={actorType:"principal" as const,actorReference:"p-1",correlationId:id("c-1","CorrelationId")};
describe("Ecosystem Runtime pure domain",()=>{
 it("validates identifiers and canonical UTC timestamps",()=>{expect(()=>identifier(" bad","TaskId")).toThrow();expect(timestamp("2026-12-19T10:00:00Z")).toBe(ts);expect(()=>timestamp("19/12/2026")).toThrow();});
 it("rejects non-string identifiers and timestamps without coercion",()=>{
  let coercionCalls=0;
  const coercible={toString(){coercionCalls+=1;return "valid-identifier";}};
  expect(()=>identifier(coercible as any,"TaskId")).toThrow(TypeError);
  expect(()=>timestamp(coercible as any)).toThrow(TypeError);
  expect(coercionCalls).toBe(0);
 });
 it("creates immutable task and checks revision transitions",()=>{const t=task();expect(Object.isFrozen(t)).toBe(true);expect(transitionTask(t,{to:"planning",expectedRevision:0,at:ts,reason:"accepted"}).revision).toBe(1);expect(()=>transitionTask(t,{to:"succeeded",expectedRevision:0,at:ts,reason:"done"})).toThrow(DomainError);expect(()=>createTask({...({} as any),id:"bad id"})).toThrow();expect(()=>createTask({...scope(),terminalAt:ts} as any)).toThrow(DomainError);expect(()=>createTask({...scope(),activePlanId:"plan-1"} as any)).toThrow(DomainError);});
 it("validates Task aggregate envelopes before transitions and Plan binding",()=>{
  const valid=task();
  expect(validateTaskAggregate(valid)).toBe(valid);
  expect(validateTaskAggregate({...valid,requestReference:"workflow-2026"} as any).requestReference).toBe("workflow-2026");
  expect(()=>validateTaskAggregate({...valid,requestReference:"bad"+String.fromCharCode(1)+"reference"} as any)).toThrow(DomainError);
  expect(()=>createTaskCreatedEventIntent({...valid,revision:-1} as any,{actorType:"system",actorReference:"runtime",occurredAt:ts,correlationId:id("c-1","CorrelationId")})).toThrow(DomainError);
  expect(()=>validateTaskAggregate({...valid,revision:-1} as any)).toThrow(DomainError);
  expect(()=>validateTaskAggregate({...valid,lastEventSequence:-1} as any)).toThrow(DomainError);
  expect(()=>validateTaskAggregate({...valid,activePlanId:id("plan-1","PlanId")} as any)).toThrow(DomainError);
  expect(()=>validateTaskAggregate({...valid,status:"succeeded",terminalAt:undefined,terminalReason:undefined} as any)).toThrow(DomainError);
  const terminal=transitionTask(valid,{to:"failed",expectedRevision:0,at:ts,reason:"finished"});
  expect(validateTaskAggregate(terminal)).toBe(terminal);
  expect(()=>validateTaskAggregate({...terminal,terminalReason:"bad"+String.fromCharCode(1)+"reason"} as any)).toThrow(DomainError);
  expect(()=>transitionTask(valid,{to:"failed",expectedRevision:0,at:ts,reason:"bad"+String.fromCharCode(1)+"reason"})).toThrow(DomainError);
  expect(()=>transitionTaskWithEventIntent(valid,{to:"failed",expectedRevision:0,at:ts,reason:"bad"+String.fromCharCode(1)+"reason"},actor)).toThrow(DomainError);
  expect(()=>validateTaskAggregate({...valid,status:"planning",terminalAt:ts,terminalReason:"forged"} as any)).toThrow(DomainError);
  expect(()=>transitionTask({...valid,status:"planning",revision:-1} as any,{to:"queued",expectedRevision:-1,at:ts,reason:"forged"})).toThrow(DomainError);
  expect(()=>activateTaskPlan({...valid,status:"planning",activePlanVersion:1} as any,activateExecutionPlan(plan(),undefined,ts),0,ts)).toThrow(DomainError);
 });
 it("rejects non-string Task digest and request reference values without coercion",()=>{
  let digestCoercionCalls=0;
  const coercibleDigest={toString(){digestCoercionCalls+=1;return "a".repeat(64);}};
  expect(()=>createTask({...scope(),requestDigest:coercibleDigest} as any)).toThrow(DomainError);
  expect(digestCoercionCalls).toBe(0);
  expect(()=>createTask({...scope(),requestReference:42} as any)).toThrow(DomainError);

  const valid=task();
  expect(()=>validateTaskAggregate({...valid,requestDigest:coercibleDigest} as any)).toThrow(DomainError);
  expect(digestCoercionCalls).toBe(0);
  let trimCalls=0;
  const coercibleReference={trim(){trimCalls+=1;return "reference";}};
  expect(()=>validateTaskAggregate({...valid,requestReference:coercibleReference} as any)).toThrow(DomainError);
  expect(trimCalls).toBe(0);
 });
 it("enforces every allowed and forbidden Task transition",()=>{expect(()=>transitionTask({...task(),status:"planning"} as any,{to:"queued",expectedRevision:0,at:ts,reason:"missing active plan"})).toThrow(DomainError);for(const from of TASK_STATES){const current={...task(),activePlanId:id("plan-1","PlanId"),activePlanVersion:1,status:from,...(from==="waiting"?{waitingReason:"external dependency"}:{})} as any;for(const to of TASK_STATES){const command:any={to,expectedRevision:0,at:ts,reason:"transition matrix",...(to==="waiting"?{waitingReason:"external dependency"}:{}),...(to==="partially_succeeded"?{reconciliationVerified:true}:{}),...(from==="awaiting_approval"&&to==="queued"?{approvalVerified:true}:{})};if(allowedTaskTransitions(from).includes(to))expect(transitionTask(current,command).status).toBe(to);else expect(()=>transitionTask(current,command)).toThrow();}}});
 it("requires waiting reason on entry and clears it when Task leaves waiting",()=>{
  const planned=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"begin planning"});
  const activePlan=activateExecutionPlan(plan(),undefined,ts);
  const bound=activateTaskPlan(planned,activePlan,planned.revision,ts);
  const waiting=transitionTask(bound,{to:"waiting",expectedRevision:bound.revision,at:ts,reason:"blocked",waitingReason:"awaiting external confirmation"});
  expect(waiting.waitingReason).toBe("awaiting external confirmation");
  expect(()=>transitionTask(bound,{to:"waiting",expectedRevision:bound.revision,at:ts,reason:"blocked"})).toThrow(DomainError);
  expect(()=>transitionTask(bound,{to:"waiting",expectedRevision:bound.revision,at:ts,reason:"blocked",waitingReason:"bad"+String.fromCharCode(1)+"reason"})).toThrow(DomainError);
  const resumed=transitionTask(waiting,{to:"running",expectedRevision:waiting.revision,at:ts,reason:"dependency resolved"});
  expect(resumed.status).toBe("running");
  expect(resumed.waitingReason).toBeUndefined();
  expect(()=>validateTaskAggregate({...waiting,waitingReason:"bad"+String.fromCharCode(1)+"reason"} as any)).toThrow(DomainError);
 });
 it("creates task and transition event intents without I/O and rejects forged transition events",()=>{const created=createTaskWithEventIntent(scope(),actor);expect(created.task.status).toBe("requested");expect(created.eventIntent.type).toBe("task.created");expect(created.eventIntent.aggregateRevision).toBe(0);expect(Object.isFrozen(created.eventIntent.payload)).toBe(true);const transitioned=transitionTaskWithEventIntent(created.task,{to:"planning",expectedRevision:0,at:ts,reason:"plan accepted"},actor);expect(transitioned.task.revision).toBe(1);expect(transitioned.eventIntent.type).toBe("task.status_changed");expect((transitioned.eventIntent.payload as any).to).toBe("planning");const forged={...created.task,status:"succeeded",revision:1,updatedAt:ts,terminalAt:ts,terminalReason:"forged"} as any;expect(()=>createTaskTransitionEventIntent(created.task,forged,"forged",{...actor,occurredAt:ts})).toThrow(DomainError);});
 it("freezes exported Task state and terminal-state policy constants",()=>{
  const states=[...TASK_STATES];
  const terminalStates=[...TERMINAL_TASK_STATES];
  expect(Object.isFrozen(TASK_STATES)).toBe(true);
  expect(Object.isFrozen(TERMINAL_TASK_STATES)).toBe(true);
  expect(()=>((TASK_STATES as any).push("injected"))).toThrow();
  expect(()=>((TERMINAL_TASK_STATES as any).push("planning"))).toThrow();
  expect([...TASK_STATES]).toEqual(states);
  expect([...TERMINAL_TASK_STATES]).toEqual(terminalStates);
 });
 it("does not expose mutable Task transition policy",()=>{
  const requested=allowedTaskTransitions("requested");
  expect(requested).toEqual(["planning","cancelled","expired","failed"]);
  expect(Object.isFrozen(requested)).toBe(true);
  expect(()=>((requested as any).push("succeeded"))).toThrow();
  expect(allowedTaskTransitions("requested")).toEqual(["planning","cancelled","expired","failed"]);
  expect(()=>allowedTaskTransitions("unknown" as any)).toThrow(DomainError);
 });
 it("rejects stale revisions and terminal mutation",()=>{const t=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"start"});expect(()=>transitionTask(t,{to:"queued",expectedRevision:0,at:ts,reason:"stale"})).toThrow();expect(()=>transitionTask(t,{to:"queued",expectedRevision:-1,at:ts,reason:"bad revision"})).toThrow();});
 it("strictly validates Task transition command records without invoking accessors",()=>{
  const valid={to:"planning" as const,expectedRevision:0,at:ts,reason:"strict command"};
  expect(transitionTask(task(),valid).status).toBe("planning");
  let getterCalls=0;
  const getter=Object.defineProperty({...valid},"reason",{get(){getterCalls+=1;return "injected";},enumerable:true});
  expect(()=>transitionTask(task(),getter as any)).toThrow(DomainError);
  expect(getterCalls).toBe(0);
  const symbolField={...valid,[Symbol("extra")]:true};
  expect(()=>transitionTask(task(),symbolField as any)).toThrow(DomainError);
  expect(()=>transitionTask(task(),{...valid,unexpected:true} as any)).toThrow(DomainError);
  const hiddenField={...valid};
  Object.defineProperty(hiddenField,"extra",{value:true,enumerable:false});
  expect(()=>transitionTask(task(),hiddenField as any)).toThrow(DomainError);
  const missingField={to:"planning",expectedRevision:0,at:ts} as any;
  expect(()=>transitionTask(task(),missingField)).toThrow(DomainError);
  expect(()=>transitionTask(task(),Object.create(valid))).toThrow(DomainError);
  expect(()=>transitionTask(task(),{...valid,approvalVerified:"yes"} as any)).toThrow(DomainError);
  expect(()=>transitionTask(task(),{...valid,reconciliationVerified:1} as any)).toThrow(DomainError);
 });
 it("requires verified approval before an awaiting Task can be queued and carries it into the event intent",()=>{
  const planning=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"begin planning"});
  const activePlan=activateExecutionPlan(plan(),undefined,ts);
  const bound=activateTaskPlan(planning,activePlan,planning.revision,ts);
  const awaiting=transitionTask(bound,{to:"awaiting_approval",expectedRevision:bound.revision,at:ts,reason:"approval required"});
  const command:any={to:"queued",expectedRevision:awaiting.revision,at:ts,reason:"approval granted"};
  expect(()=>transitionTask(awaiting,command)).toThrow(DomainError);
  const approved=transitionTask(awaiting,{...command,approvalVerified:true});
  expect(approved.status).toBe("queued");
  const withIntent=transitionTaskWithEventIntent(awaiting,{...command,approvalVerified:true},actor);
  expect(withIntent.task.status).toBe("queued");
  expect(withIntent.eventIntent.type).toBe("task.status_changed");
  expect(()=>transitionTaskWithEventIntent(awaiting,command,actor)).toThrow(DomainError);
 });
 it("validates graph, duplicate edges and deterministic topological order",()=>{const steps:any=[{id:"s2",key:"b",required:true,dependsOn:["s1"],postconditions:[],status:"pending"},{id:"s1",key:"a",required:true,dependsOn:[],postconditions:[],status:"pending"}];expect(validatePlanGraph(steps)).toEqual(["s1","s2"]);expect(()=>validatePlanGraph([{...steps[0],dependsOn:["missing"]},{...steps[1]}])).toThrow();expect(()=>validatePlanGraph([{...steps[0],dependsOn:["s1","s1"]},{...steps[1]}])).toThrow();expect(()=>validatePlanGraph([{...steps[0],id:"s1",dependsOn:["s2"]},{...steps[1],dependsOn:["s1"]}])).toThrow();});
 it("activates immutable plans with monotonic versions and rejects runtime activation injection",()=>{const p=plan();expect(activateExecutionPlan(p,undefined,ts).activatedAt).toBe(ts);expect(()=>activateExecutionPlan(p,1,ts)).toThrow();expect(()=>activateExecutionPlan(p,undefined,timestamp("2026-12-19T09:59:59Z"))).toThrow(DomainError);expect(()=>createExecutionPlan({...({} as any),id:id("plan-2","PlanId"),taskId:id("task-1","TaskId"),version:0,schemaVersion:1,createdAt:ts,steps:[{...requiredStep,id:id("s2","StepId")}],provenanceDigest:"d".repeat(64)})).toThrow();expect(()=>createExecutionPlan({...({...p,topologicalOrder:undefined} as any),activatedAt:ts})).toThrow(DomainError);expect(()=>createExecutionPlan({...({} as any),id:id("plan-3","PlanId"),taskId:id("task-1","TaskId"),version:1,schemaVersion:1,createdAt:ts,steps:[{...requiredStep,id:id("step-3","StepId")}],provenanceDigest:"e".repeat(64)})).toThrow(DomainError);expect(()=>createExecutionPlan({...({} as any),id:id("plan-4","PlanId"),taskId:id("task-1","TaskId"),version:1,schemaVersion:1,createdAt:ts,steps:[{...requiredStep,id:id("step-4","StepId"),status:"pending",runtimeFlag:true}],provenanceDigest:"f".repeat(64)})).toThrow(DomainError);expect(()=>createExecutionPlan({...({} as any),id:id("plan-5","PlanId"),taskId:id("task-1","TaskId"),version:1,schemaVersion:1,createdAt:ts,steps:[{...requiredStep,id:id("step-5","StepId"),status:"pending"}],provenanceDigest:"a".repeat(64),active:true})).toThrow(DomainError);});
 it("deep-freezes activated Plan snapshots even when given mutable input",()=>{
  const source=plan();
  const mutablePlan={...source,steps:source.steps.map(step=>({...step,dependsOn:[...step.dependsOn],postconditions:[...step.postconditions]})),topologicalOrder:[...source.topologicalOrder]};
  const activated=activateExecutionPlan(mutablePlan as any,undefined,ts);
  expect(Object.isFrozen(activated)).toBe(true);
  expect(Object.isFrozen(activated.steps)).toBe(true);
  expect(Object.isFrozen(activated.steps[0])).toBe(true);
  expect(Object.isFrozen(activated.steps[0].dependsOn)).toBe(true);
  expect(Object.isFrozen(activated.steps[0].postconditions)).toBe(true);
  expect(Object.isFrozen(activated.topologicalOrder)).toBe(true);
 });
 it("enforces canonical Plan membership, dependency prerequisites and verified approval gates",()=>{
  const dependent:any={id:id("s2","StepId"),key:"b",required:true,dependsOn:[id("s1","StepId")],postconditions:[],status:"pending"};
  const prerequisite:any={id:id("s1","StepId"),key:"a",required:true,dependsOn:[],postconditions:[],status:"pending"};
  const dependencyPlan=activateExecutionPlan(createExecutionPlan({id:id("dependency-plan","PlanId"),taskId:id("task-1","TaskId"),version:1 as any,schemaVersion:1,createdAt:ts,steps:[dependent,prerequisite],provenanceDigest:"b".repeat(64)}),undefined,ts);
  expect(()=>transitionStep(dependencyPlan,id("s2","StepId"),"ready")).toThrow(DomainError);
  const completedPrerequisitePlan={...dependencyPlan,steps:Object.freeze(dependencyPlan.steps.map(step=>step.id===id("s1","StepId")?Object.freeze({...step,status:"succeeded" as const}):step))};
  expect(transitionStep(completedPrerequisitePlan,id("s2","StepId"),"ready").steps.find(step=>step.id===id("s2","StepId"))?.status).toBe("ready");
  expect(()=>transitionStep({...dependencyPlan,steps:Object.freeze([...dependencyPlan.steps,{...prerequisite,id:id("s3","StepId"),key:"extra"}])},id("s2","StepId"),"ready")).toThrow(DomainError);
  const approvalBase=createExecutionPlan({id:id("approval-plan","PlanId"),taskId:id("task-1","TaskId"),version:1 as any,schemaVersion:1,createdAt:ts,steps:[{...dependent,id:id("approval-step","StepId"),key:"gated",dependsOn:[]}],provenanceDigest:"d".repeat(64)});
  const approvalPlan=activateExecutionPlan(approvalBase,undefined,ts);
  const ready=transitionStep(approvalPlan,id("approval-step","StepId"),"ready");
  const awaiting=transitionStep(ready,id("approval-step","StepId"),"awaiting_approval");
  expect(()=>transitionStep(awaiting,id("approval-step","StepId"),"queued")).toThrow(DomainError);
  expect(()=>transitionStep(awaiting,id("approval-step","StepId"),"queued",false)).toThrow(DomainError);
  const queued=transitionStep(awaiting,id("approval-step","StepId"),"queued",true);expect(queued.steps[0].status).toBe("queued");expect(Object.isFrozen(queued)).toBe(true);expect(Object.isFrozen(queued.steps)).toBe(true);expect(Object.isFrozen(queued.steps[0].dependsOn)).toBe(true);
 });
 it("rejects success without verified required postconditions and handles optional steps",()=>{
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:false}})).toThrow();
  expect(evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:true}})).toBe("succeeded");
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:Object.create({proof:true})})).toThrow();
  expect(()=>evaluateTaskOutcome([{...requiredStep,required:false,status:"pending",postconditions:[]}],{postconditionsVerified:{}})).toThrow();
  expect(evaluateTaskOutcome([{...requiredStep,required:false,postconditions:[]}],{postconditionsVerified:{}})).toBe("succeeded");
  expect(evaluateTaskOutcome([requiredStep,{...requiredStep,id:"s2",key:"optional-failed",required:false,status:"failed"}],{postconditionsVerified:{proof:true}})).toBe("succeeded");
  expect(evaluateTaskOutcome([{...requiredStep,status:"failed"}],{postconditionsVerified:{proof:false}})).toBe("failed");
  const successfulOptional={...requiredStep,id:"s2",key:"optional-success",required:false,status:"succeeded"};
  const failedRequired={...requiredStep,status:"failed"};
  expect(evaluateTaskOutcome([failedRequired,successfulOptional],{postconditionsVerified:{proof:true},reconciliationVerified:true})).toBe("partially_succeeded");
  expect(()=>evaluateTaskOutcome([failedRequired,successfulOptional],{postconditionsVerified:{proof:false},reconciliationVerified:true})).toThrow();
  expect(()=>evaluateTaskOutcome([failedRequired,{...successfulOptional,status:"pending"}],{postconditionsVerified:{proof:true},reconciliationVerified:true})).toThrow();
  expect(()=>evaluateTaskOutcome([failedRequired,{...successfulOptional,postconditions:["unverified-proof"]}],{postconditionsVerified:{proof:true},reconciliationVerified:true})).toThrow();
  expect(()=>evaluateTaskOutcome([{...requiredStep,status:"pending"}],{postconditionsVerified:{proof:true}})).toThrow();
  expect(()=>evaluateTaskOutcome([requiredStep,{...requiredStep,id:"s2",key:"required"}],{postconditionsVerified:{proof:true}})).toThrow(DomainError);
  expect(()=>evaluateTaskOutcome([{...requiredStep,required:"yes"} as any],{postconditionsVerified:{proof:true}})).toThrow(DomainError);
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:"true"} as any})).toThrow(DomainError);
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:true},unexpected:true} as any)).toThrow(DomainError);
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:{["bad"+String.fromCharCode(1)+"key"]:true}})).toThrow(DomainError);
 });
 it("classifies idempotent replay and rejects key reuse with a different digest",()=>{const base:any={accountId:id("a-1","AccountId"),principalId:id("p-1","PrincipalId"),key:id("key-1","IdempotencyKey"),requestDigest:"a".repeat(64)};expect(classifyIdempotencyRequest(base)).toBe("new");expect(classifyIdempotencyRequest(base,base)).toBe("replay");expect(()=>classifyIdempotencyRequest({...base,requestDigest:"b".repeat(64)},base)).toThrow(DomainError);expect(classifyIdempotencyRequest({...base,principalId:id("p-2","PrincipalId")},base)).toBe("new");});
 it("rejects malformed candidate and existing idempotency identity envelopes",()=>{
  const base:any={accountId:id("a-1","AccountId"),principalId:id("p-1","PrincipalId"),key:id("key-1","IdempotencyKey"),requestDigest:"a".repeat(64)};
  expect(classifyIdempotencyRequest(base,undefined)).toBe("new");
  expect(()=>classifyIdempotencyRequest(base,null as any)).toThrow(DomainError);
  const invalidCandidates:any[]=[
   {...base,accountId:"bad account"},
   {...base,principalId:"bad principal"},
   {...base,key:"bad key"},
   {...base,requestDigest:"not-a-digest"},
   {...base,unexpected:true},
   Object.create({inherited:true,...base}),
   Object.defineProperty({...base},"key",{get(){throw new Error("getter must not run")},enumerable:true}),
  ];
  for(const candidate of invalidCandidates)expect(()=>classifyIdempotencyRequest(candidate)).toThrow(DomainError);
  const symbolCandidate={...base,[Symbol("extra")]:true};
  expect(()=>classifyIdempotencyRequest(symbolCandidate as any)).toThrow(DomainError);
  const invalidExisting:any[]=[
   {...base,accountId:"bad account"},
   {...base,principalId:"bad principal"},
   {...base,key:"bad key"},
   {...base,requestDigest:"not-a-digest"},
   {...base,unexpected:true},
   Object.create({inherited:true,...base}),
   Object.defineProperty({...base},"requestDigest",{get(){throw new Error("getter must not run")},enumerable:true}),
  ];
  for(const existing of invalidExisting)expect(()=>classifyIdempotencyRequest(base,existing)).toThrow(DomainError);
  expect(classifyIdempotencyRequest({...base,requestDigest:"A".repeat(64)},base)).toBe("replay");
  expect(classifyIdempotencyRequest({...base,accountId:id("a-2","AccountId")},base)).toBe("new");
 });
 it("binds Plan versions to Task and rejects attempts against stale Plans",()=>{
  const a:any={id:id("at-1","AttemptId"),taskId:id("task-1","TaskId"),planId:id("plan-1","PlanId"),planVersion:1,stepId:id("step-1","StepId"),ordinal:1,status:"created",createdAt:ts,updatedAt:ts};
  const planning=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"begin planning"});
  const activePlan=activateExecutionPlan(plan(),undefined,ts);
  const bound=activateTaskPlan(planning,activePlan,planning.revision,ts);
  expect(bound.activePlanId).toBe(activePlan.id);expect(bound.activePlanVersion).toBe(1);expect(bound.revision).toBe(2);
  expect(()=>activateTaskPlan(planning,{...activePlan,version:0} as any,planning.revision,ts)).toThrow(DomainError);
  expect(()=>activateTaskPlan(planning,{...activePlan,createdAt:timestamp("2026-12-19T10:00:01Z")} as any,planning.revision,ts)).toThrow(DomainError);
  expect(()=>activateTaskPlan(planning,{...activePlan,id:"invalid plan id"} as any,planning.revision,ts)).toThrow(DomainError);
  const withIntent=activateTaskPlanWithEventIntent(planning,activePlan,{actorType:"system",actorReference:"runtime",occurredAt:ts,correlationId:id("c-1","CorrelationId")});
  expect(withIntent.eventIntent.type).toBe("task.plan_activated");
  const runnablePlan=transitionStep(transitionStep(activePlan,id("step-1","StepId"),"ready"),id("step-1","StepId"),"queued");
  expect(()=>recordAttempt(a,[],planning,runnablePlan)).toThrow(DomainError);
  expect(recordAttempt(a,[],bound,runnablePlan).ordinal).toBe(1);
  expect(()=>activateTaskPlan(bound,activePlan,bound.revision,ts)).toThrow(DomainError);
  const laterActivation=timestamp("2026-12-19T10:00:01Z");
  const laterPlan=activateExecutionPlan(plan(2,"plan-2"),1,laterActivation);
  const laterRunnablePlan=transitionStep(transitionStep(laterPlan,id("step-1","StepId"),"ready"),id("step-1","StepId"),"queued");
  const rebound=activateTaskPlan(bound,laterPlan,bound.revision,laterActivation);
  const laterAttempt={...a,id:id("at-2","AttemptId"),planId:id("plan-2","PlanId"),planVersion:2,createdAt:laterActivation,updatedAt:laterActivation};
  expect(()=>recordAttempt(a,[],rebound,runnablePlan)).toThrow(DomainError);
  expect(recordAttempt(laterAttempt,[],rebound,laterRunnablePlan).ordinal).toBe(1);
  expect(()=>activateTaskPlan(bound,activateExecutionPlan(plan(3,"plan-3"),2,laterActivation),bound.revision,laterActivation)).toThrow(DomainError);
  expect(()=>recordAttempt({...laterAttempt,id:id("at-3","AttemptId"),ordinal:3},[laterAttempt],rebound,laterRunnablePlan)).toThrow();expect(()=>recordAttempt({...laterAttempt,id:id("at-4","AttemptId"),ordinal:3},[{...laterAttempt,ordinal:2}],rebound,laterRunnablePlan)).toThrow(DomainError);
  expect(()=>recordAttempt({...laterAttempt,status:"succeeded"},[],rebound,laterRunnablePlan)).toThrow(DomainError);
  expect(()=>recordAttempt({...laterAttempt,status:"running"},[],rebound,laterRunnablePlan)).toThrow(DomainError);
  expect(()=>recordAttempt({...laterAttempt,failureCode:"failed"},[],rebound,laterRunnablePlan)).toThrow(DomainError);
  expect(()=>recordAttempt({...laterAttempt,taskId:id("task-2","TaskId")},[],rebound,laterRunnablePlan)).toThrow();
  expect(transitionAttempt(a,"leased",ts).status).toBe("leased");expect(()=>transitionAttempt({...a,status:"forged"} as any,"leased",ts)).toThrow(DomainError);expect(()=>transitionAttempt({...a,updatedAt:"invalid"} as any,"leased",ts)).toThrow(DomainError);expect(()=>transitionAttempt(a,"forged" as any,ts)).toThrow(DomainError);expect(()=>transitionAttempt({...a,diagnosticReference:""} as any,"leased",ts)).toThrow(DomainError);
 });
 it("validates task event actor, correlation, sequence, schema and classification",()=>{
  expect(validateTaskEvent(event,0).sequence).toBe(1);const revisionEvent={...event,sequence:2,type:"task.status_changed",aggregateRevision:1,payload:{from:"requested",to:"planning",revision:1,reason:"begin planning"}};expect(validateTaskEvent(revisionEvent,1,0).aggregateRevision).toBe(1);expect(()=>validateTaskEvent({...revisionEvent,aggregateRevision:0},2,1)).toThrow(DomainError);expect(()=>validateTaskEvent(event,1,-1)).toThrow(DomainError);
  const statusChanged={...event,sequence:2,type:"task.status_changed",aggregateRevision:1,payload:{from:"requested",to:"planning",revision:1,reason:"begin planning"}};
  expect(validateTaskEvent(statusChanged,1,0).aggregateRevision).toBe(1);
  expect(()=>validateTaskEvent({...statusChanged,payload:{...statusChanged.payload,to:"running"}},1,0)).toThrow(DomainError);
  expect(()=>validateTaskEvent({...statusChanged,payload:{...statusChanged.payload,revision:2}},1,0)).toThrow(DomainError);
  const planActivated={...event,sequence:2,type:"task.plan_activated",aggregateRevision:1,payload:{planId:"plan-1",planVersion:1,activatedAt:ts,revision:1}};
  expect(validateTaskEvent(planActivated,1,0).type).toBe("task.plan_activated");
  expect(()=>validateTaskEvent({...planActivated,payload:{...planActivated.payload,activatedAt:timestamp("2026-12-19T09:59:59Z")}},1,0)).toThrow(DomainError);
  expect(()=>validateTaskEvent({...event,sequence:3},0)).toThrow();
  expect(()=>validateTaskEvent({...event,actorType:"root"},0)).toThrow();
  expect(()=>validateTaskEvent({...event,actorReference:""},0)).toThrow();
  expect(()=>validateTaskEvent({...event,correlationId:"bad id"},0)).toThrow();
  expect(()=>validateTaskEvent({...event,causationId:"bad id"},0)).toThrow();
  expect(()=>validateTaskEvent({...event,classification:"secret"},0)).toThrow();
  expect(()=>validateTaskEvent({...event,aggregateRevision:-1},0)).toThrow();
  expect(()=>validateTaskEvent({...event,recordedAt:timestamp("2026-12-19T09:59:59Z")},0)).toThrow();
 });
 it("bounds JSON payloads and returns a detached deeply frozen snapshot",()=>{
  const validated=validateTaskEvent(event,0);
  expect(Object.isFrozen(validated.payload)).toBe(true);
  expect(Object.isFrozen(event.payload)).toBe(false);
  expect(()=>validateTaskEvent({...event,payload:{value:undefined}},0)).toThrow();
  expect(()=>validateTaskEvent({...event,payload:{...event.payload,unexpected:true}},0)).toThrow(DomainError);
  expect(()=>validateTaskEvent({...event,type:"task.unknown"},0)).toThrow(DomainError);
  expect(()=>validateTaskEvent({...event,schemaVersion:2},0)).toThrow(DomainError);
  expect(()=>validateTaskEvent({...event,aggregateRevision:1},0)).toThrow(DomainError);
  expect(()=>validateTaskEvent({...event,payload:{value:Number.NaN}},0)).toThrow();
  let deep:any={value:true};for(let i=0;i<10;i++)deep={nested:deep};
  expect(()=>validateTaskEvent({...event,payload:deep},0)).toThrow();
  expect(()=>validateTaskEvent({...event,payload:Object.create({inherited:true})},0)).toThrow();
 });

 it("rejects unsafe Outcome Step and evidence records without invoking accessors",()=>{
  let stepGetterCalls=0;
  const getterStep=Object.defineProperty({...requiredStep},"status",{get(){stepGetterCalls+=1;return "succeeded";},enumerable:true});
  expect(()=>evaluateTaskOutcome([getterStep] as any,{postconditionsVerified:{proof:true}})).toThrow(DomainError);
  expect(stepGetterCalls).toBe(0);

  const symbolStep={...requiredStep,[Symbol("extra")]:true};
  expect(()=>evaluateTaskOutcome([symbolStep] as any,{postconditionsVerified:{proof:true}})).toThrow(DomainError);
  const unknownStep={...requiredStep,unexpected:true};
  expect(()=>evaluateTaskOutcome([unknownStep] as any,{postconditionsVerified:{proof:true}})).toThrow(DomainError);
  const hiddenStep=Object.defineProperty({...requiredStep},"hidden",{value:true,enumerable:false});
  expect(()=>evaluateTaskOutcome([hiddenStep] as any,{postconditionsVerified:{proof:true}})).toThrow(DomainError);

  let evidenceGetterCalls=0;
  const getterEvidence=Object.defineProperty({reconciliationVerified:false},"postconditionsVerified",{get(){evidenceGetterCalls+=1;return {proof:true};},enumerable:true});
  expect(()=>evaluateTaskOutcome([requiredStep],getterEvidence as any)).toThrow(DomainError);
  expect(evidenceGetterCalls).toBe(0);

  let mapGetterCalls=0;
  const getterMap=Object.defineProperty({},"proof",{get(){mapGetterCalls+=1;return true;},enumerable:true});
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:getterMap} as any)).toThrow(DomainError);
  expect(mapGetterCalls).toBe(0);

  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:true,[Symbol("extra")]:true} as any})).toThrow(DomainError);
  const hiddenMap=Object.defineProperty({proof:true},"hidden",{value:true,enumerable:false});
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:hiddenMap})).toThrow(DomainError);
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:"true"} as any})).toThrow(DomainError);
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:true},[Symbol("extra")]:true} as any)).toThrow(DomainError);

  expect(evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:true}})).toBe("succeeded");
 });
 it("rejects successful Outcome Steps whose dependencies did not succeed",()=>{
  const dependency={id:"dependency",key:"dependency",required:false,dependsOn:[],postconditions:[],status:"failed"};
  const dependent={...requiredStep,dependsOn:["dependency"],status:"succeeded"};
  expect(()=>evaluateTaskOutcome([dependency,dependent] as any,{postconditionsVerified:{proof:true}})).toThrow(DomainError);

  const succeededDependency={...dependency,status:"succeeded"};
  expect(evaluateTaskOutcome([succeededDependency,dependent] as any,{postconditionsVerified:{proof:true}})).toBe("succeeded");
 });
 it("rejects sparse and decorated Outcome arrays",()=>{
  const sparseSteps:any[]=[];
  sparseSteps.length=1;
  expect(()=>evaluateTaskOutcome(sparseSteps,{postconditionsVerified:{}})).toThrow(DomainError);

  const sparseDependencies:any[]=[];
  sparseDependencies.length=1;
  expect(()=>evaluateTaskOutcome([{...requiredStep,dependsOn:sparseDependencies}],{postconditionsVerified:{proof:true}})).toThrow(DomainError);

  const sparsePostconditions:any[]=[];
  sparsePostconditions.length=1;
  expect(()=>evaluateTaskOutcome([{...requiredStep,postconditions:sparsePostconditions}],{postconditionsVerified:{proof:true}})).toThrow(DomainError);

  const decoratedSteps:any=[requiredStep];
  decoratedSteps.extra=true;
  expect(()=>evaluateTaskOutcome(decoratedSteps,{postconditionsVerified:{proof:true}})).toThrow(DomainError);

  const symbolDependencies:any[]=[];
  (symbolDependencies as any)[Symbol("extra")]=true;
  expect(()=>evaluateTaskOutcome([{...requiredStep,dependsOn:symbolDependencies}],{postconditionsVerified:{proof:true}})).toThrow(DomainError);

  const decoratedPostconditions:any=["proof"];
  Object.defineProperty(decoratedPostconditions,"extra",{value:"unexpected",enumerable:false});
  expect(()=>evaluateTaskOutcome([{...requiredStep,postconditions:decoratedPostconditions}],{postconditionsVerified:{proof:true}})).toThrow(DomainError);

  for (const invalidMap of [null, 42, "invalid", true, ["proof"]]) {
   expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:invalidMap} as any)).toThrow(DomainError);
  }
  const customPrototypeArray:any[]=[requiredStep];
  Object.setPrototypeOf(customPrototypeArray,{custom:true});
  expect(()=>evaluateTaskOutcome(customPrototypeArray,{postconditionsVerified:{proof:true}})).toThrow(DomainError);
  const customDependencyPrototype:any[]=[];
  Object.setPrototypeOf(customDependencyPrototype,{custom:true});
  expect(()=>evaluateTaskOutcome([{...requiredStep,dependsOn:customDependencyPrototype}],{postconditionsVerified:{proof:true}})).toThrow(DomainError);
 });


 it("strictly validates JSON values without invoking accessors",()=>{
  const valid={nested:[null,true,42,"text",{safe:"value"}]};
  expect(()=>validateJsonValue(valid)).not.toThrow();
  expect(()=>validateJsonValue([])).not.toThrow();
  expect(()=>validateJsonValue(Object.create(null))).toThrow(DomainError);
  expect(()=>validateJsonValue(Number.NaN)).toThrow(DomainError);
  expect(()=>validateJsonValue(Number.POSITIVE_INFINITY)).toThrow(DomainError);
  expect(()=>validateJsonValue(undefined)).toThrow(DomainError);
  expect(()=>validateJsonValue(()=>true)).toThrow(DomainError);
  expect(()=>validateJsonValue(new Date())).toThrow(DomainError);
  const sparse:any[]=[]; sparse.length=2; sparse[1]="present";
  expect(()=>validateJsonValue(sparse)).toThrow(DomainError);
  const decorated:any[]=["valid"]; (decorated as any).extra=true;
  expect(()=>validateJsonValue(decorated)).toThrow(DomainError);
  const symbolArray:any[]=["valid"]; (symbolArray as any)[Symbol("extra")]=true;
  expect(()=>validateJsonValue(symbolArray)).toThrow(DomainError);
  const hiddenArray:any[]=["valid"]; Object.defineProperty(hiddenArray,"extra",{value:true,enumerable:false});
  expect(()=>validateJsonValue(hiddenArray)).toThrow(DomainError);
  const symbolObject={safe:true,[Symbol("extra")]:true};
  expect(()=>validateJsonValue(symbolObject)).toThrow(DomainError);
  const hiddenObject=Object.defineProperty({safe:true},"hidden",{value:true,enumerable:false});
  expect(()=>validateJsonValue(hiddenObject)).toThrow(DomainError);
  let getterCalls=0;
  const getterObject=Object.defineProperty({},"danger",{get(){getterCalls+=1;return true;},enumerable:true});
  expect(()=>validateJsonValue(getterObject)).toThrow(DomainError);
  expect(getterCalls).toBe(0);
  let setterCalls=0;
  const setterObject=Object.defineProperty({},"danger",{set(_value){setterCalls+=1;},enumerable:true});
  expect(()=>validateJsonValue(setterObject)).toThrow(DomainError);
  expect(setterCalls).toBe(0);
  const unsafeKey=JSON.parse('{"__proto__":{"polluted":true}}');
  expect(()=>validateJsonValue(unsafeKey)).toThrow(DomainError);
  const cycle:any={}; cycle.self=cycle;
  expect(()=>validateJsonValue(cycle)).toThrow(DomainError);
  const shared={value:1};
  expect(()=>validateJsonValue({left:shared,right:shared})).not.toThrow();
  expect(()=>validateJsonValue({a:{b:{c:true}}},1,512)).toThrow(DomainError);
  expect(()=>validateJsonValue([1,2,3],8,3)).toThrow(DomainError);
  expect(()=>validateJsonValue([], -1, 512)).toThrow(DomainError);
  expect(()=>validateJsonValue([], 8, 0)).toThrow(DomainError);
 });
 it("strictly validates ExecutionPlan and Step data records without invoking accessors",()=>{
  const base=plan();
  expect(validateExecutionPlan(base)).toEqual(["step-1"]);

  let planGetterCalls=0;
  const getterPlan=Object.defineProperty({...base},"version",{get(){planGetterCalls+=1;return 1;},enumerable:true});
  expect(()=>validateExecutionPlan(getterPlan as any)).toThrow(DomainError);
  expect(planGetterCalls).toBe(0);
  expect(()=>validateExecutionPlan({...base,[Symbol("extra")]:true} as any)).toThrow(DomainError);
  expect(()=>validateExecutionPlan({...base,unexpected:true} as any)).toThrow(DomainError);
  expect(()=>validateExecutionPlan(Object.defineProperty({...base},"hidden",{value:true,enumerable:false}) as any)).toThrow(DomainError);

  let stepGetterCalls=0;
  const getterStep=Object.defineProperty({...base.steps[0]},"status",{get(){stepGetterCalls+=1;return "pending";},enumerable:true});
  expect(()=>createExecutionPlan({...base,steps:[getterStep]} as any)).toThrow(DomainError);
  expect(stepGetterCalls).toBe(0);
  expect(()=>createExecutionPlan({...base,steps:[{...base.steps[0],[Symbol("extra")]:true}]} as any)).toThrow(DomainError);
  expect(()=>createExecutionPlan({...base,steps:[{...base.steps[0],unexpected:true}]} as any)).toThrow(DomainError);
  expect(()=>createExecutionPlan({...base,steps:[Object.defineProperty({...base.steps[0]},"hidden",{value:true,enumerable:false})]} as any)).toThrow(DomainError);

  const sparseSteps:any[]=[]; sparseSteps.length=1;
  expect(()=>createExecutionPlan({...base,steps:sparseSteps} as any)).toThrow(DomainError);
  const decoratedSteps:any=[base.steps[0]]; decoratedSteps.extra=true;
  expect(()=>createExecutionPlan({...base,steps:decoratedSteps} as any)).toThrow(DomainError);
  const symbolSteps:any[]=[base.steps[0]]; (symbolSteps as any)[Symbol("extra")]=true;
  expect(()=>createExecutionPlan({...base,steps:symbolSteps} as any)).toThrow(DomainError);

  const sparseDependencies:any[]=[]; sparseDependencies.length=1;
  expect(()=>createExecutionPlan({...base,steps:[{...base.steps[0],dependsOn:sparseDependencies}]} as any)).toThrow(DomainError);
  const decoratedPostconditions:any=["proof"]; (decoratedPostconditions as any).extra="unexpected";
  expect(()=>createExecutionPlan({...base,steps:[{...base.steps[0],postconditions:decoratedPostconditions}]} as any)).toThrow(DomainError);
  const symbolDependencies:any[]=[]; (symbolDependencies as any)[Symbol("extra")]=true;
  expect(()=>createExecutionPlan({...base,steps:[{...base.steps[0],dependsOn:symbolDependencies}]} as any)).toThrow(DomainError);

  let dependencyGetterCalls=0;
  const getterDependencies=Object.defineProperty([],"0",{get(){dependencyGetterCalls+=1;return "step-1";},enumerable:true,configurable:true});
  getterDependencies.length=1;
  expect(()=>createExecutionPlan({...base,steps:[{...base.steps[0],dependsOn:getterDependencies}]} as any)).toThrow(DomainError);
  expect(dependencyGetterCalls).toBe(0);

  const activated=activateExecutionPlan(base,undefined,ts);
  const sparseOrder:any[]=[]; sparseOrder.length=1;
  expect(()=>validateExecutionPlan({...activated,topologicalOrder:sparseOrder} as any)).toThrow(DomainError);
  const decoratedOrder:any=[...activated.topologicalOrder]; decoratedOrder.extra=true;
  expect(()=>validateExecutionPlan({...activated,topologicalOrder:decoratedOrder} as any)).toThrow(DomainError);
  expect(()=>validateExecutionPlan({...activated,topologicalOrder:[id("wrong-step","StepId")]} as any)).toThrow(DomainError);
 });

 it("rejects non-string ExecutionPlan provenance digests without coercion",()=>{
  let coercionCalls=0;
  const coercibleDigest={toString(){coercionCalls+=1;return "c".repeat(64);}};
  const base=plan();
  expect(()=>validateExecutionPlan({...base,provenanceDigest:coercibleDigest} as any)).toThrow(DomainError);
  expect(coercionCalls).toBe(0);
  expect(()=>createExecutionPlan({id:base.id,taskId:base.taskId,version:base.version,schemaVersion:base.schemaVersion,createdAt:base.createdAt,steps:base.steps,provenanceDigest:coercibleDigest} as any)).toThrow(DomainError);
  expect(coercionCalls).toBe(0);
 });
 it("strictly validates Attempt records and prior history without invoking accessors",()=>{
  const a:any={id:id("at-strict","AttemptId"),taskId:id("task-1","TaskId"),planId:id("plan-1","PlanId"),planVersion:1,stepId:id("step-1","StepId"),ordinal:1,status:"created",createdAt:ts,updatedAt:ts};
  const planning=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"begin planning"});
  const active=activateExecutionPlan(plan(),undefined,ts);
  const bound=activateTaskPlan(planning,active,planning.revision,ts);
  const runnable=transitionStep(transitionStep(active,id("step-1","StepId"),"ready"),id("step-1","StepId"),"queued");
  expect(recordAttempt(a,[],bound,runnable).ordinal).toBe(1);

  let getterCalls=0;
  const getterAttempt=Object.defineProperty({...a},"status",{get(){getterCalls+=1;return "created";},enumerable:true});
  expect(()=>recordAttempt(getterAttempt as any,[],bound,runnable)).toThrow(DomainError);
  expect(getterCalls).toBe(0);
  expect(()=>recordAttempt({...a,[Symbol("extra")]:true},[],bound,runnable)).toThrow(DomainError);
  expect(()=>recordAttempt({...a,unexpected:true},[],bound,runnable)).toThrow(DomainError);
  expect(()=>recordAttempt(Object.defineProperty({...a},"hidden",{value:true,enumerable:false}) as any,[],bound,runnable)).toThrow(DomainError);
  expect(()=>transitionAttempt(getterAttempt as any,"leased",ts)).toThrow(DomainError);

  const sparse:any[]=[]; sparse.length=1;
  expect(()=>recordAttempt(a,sparse,bound,runnable)).toThrow(DomainError);
  const decorated:any[]=[a]; (decorated as any).extra=true;
  expect(()=>recordAttempt({...a,id:id("at-2","AttemptId"),ordinal:2},decorated,bound,runnable)).toThrow(DomainError);
  const symbolPrior:any[]=[a]; (symbolPrior as any)[Symbol("extra")]=true;
  expect(()=>recordAttempt({...a,id:id("at-2","AttemptId"),ordinal:2},symbolPrior,bound,runnable)).toThrow(DomainError);

  let priorGetterCalls=0;
  const getterPrior=Object.defineProperty([],"0",{get(){priorGetterCalls+=1;return a;},enumerable:true,configurable:true});
  getterPrior.length=1;
  expect(()=>recordAttempt({...a,id:id("at-2","AttemptId"),ordinal:2},getterPrior,bound,runnable)).toThrow(DomainError);
  expect(priorGetterCalls).toBe(0);

  const getterPriorRecord=Object.defineProperty({...a},"ordinal",{get(){priorGetterCalls+=1;return 1;},enumerable:true});
  expect(()=>recordAttempt({...a,id:id("at-2","AttemptId"),ordinal:2},[getterPriorRecord] as any,bound,runnable)).toThrow(DomainError);
  expect(priorGetterCalls).toBe(0);
  expect(()=>recordAttempt(a,[],{...bound,unexpected:true} as any,runnable)).toThrow(DomainError);
 });
 it("prevents a new Attempt while the prior Attempt for the same Step remains active",()=>{
  const base:any={id:id("attempt-1","AttemptId"),taskId:id("task-1","TaskId"),planId:id("plan-1","PlanId"),planVersion:1,stepId:id("step-1","StepId"),ordinal:1,status:"created",createdAt:ts,updatedAt:ts};
  const planning=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"begin planning"});
  const activePlan=activateExecutionPlan(plan(),undefined,ts);
  const bound=activateTaskPlan(planning,activePlan,planning.revision,ts);
  const queuedPlan=transitionStep(transitionStep(activePlan,id("step-1","StepId"),"ready"),id("step-1","StepId"),"queued");
  const created=recordAttempt(base,[],bound,queuedPlan);
  const leased=transitionAttempt(created,"leased",ts);
  const running=transitionAttempt(leased,"running",ts);
  const retry:any={...base,id:id("attempt-2","AttemptId"),ordinal:2};
  expect(()=>recordAttempt(retry,[running],bound,queuedPlan)).toThrow(DomainError);

  const failed=transitionAttempt(running,"failed",ts);
  expect(recordAttempt(retry,[failed],bound,queuedPlan).ordinal).toBe(2);
 });
 it("validates cross-aggregate Attempt, Step and Task consistency",()=>{
  const base:any={id:id("consistency-attempt-1","AttemptId"),taskId:id("task-1","TaskId"),planId:id("plan-1","PlanId"),planVersion:1,stepId:id("step-1","StepId"),ordinal:1,status:"created",createdAt:ts,updatedAt:ts};
  const planning=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"begin planning"});
  const activePlan=activateExecutionPlan(plan(),undefined,ts);
  const bound=activateTaskPlan(planning,activePlan,planning.revision,ts);
  const queuedPlan=transitionStep(transitionStep(activePlan,id("step-1","StepId"),"ready"),id("step-1","StepId"),"queued");
  expect(()=>validateAttemptConsistency(bound,queuedPlan,[base])).not.toThrow();

  const leased=transitionAttempt(base,"leased",ts);
  const runningAttempt=transitionAttempt(leased,"running",ts);
  const runningPlan=transitionStep(queuedPlan,id("step-1","StepId"),"running");
  const runningTask=transitionTask(bound,{to:"queued",expectedRevision:bound.revision,at:ts,reason:"queue task"});
  const executingTask=transitionTask(runningTask,{to:"running",expectedRevision:runningTask.revision,at:ts,reason:"start execution"});
  expect(()=>validateAttemptConsistency(executingTask,runningPlan,[runningAttempt])).not.toThrow();

  const overlapping:any={...base,id:id("consistency-attempt-2","AttemptId"),ordinal:2,status:"leased"};
  expect(()=>validateAttemptConsistency(executingTask,runningPlan,[runningAttempt,overlapping])).toThrow(DomainError);

  const cancelledStepPlan=transitionStep(runningPlan,id("step-1","StepId"),"cancelled");
  expect(()=>validateAttemptConsistency(executingTask,cancelledStepPlan,[runningAttempt])).toThrow(DomainError);

  const failedTask=transitionTask(executingTask,{to:"failed",expectedRevision:executingTask.revision,at:ts,reason:"terminal failure"});
  expect(()=>validateAttemptConsistency(failedTask,runningPlan,[runningAttempt])).toThrow(DomainError);

  const gap:any={...base,ordinal:2};
  expect(()=>validateAttemptConsistency(bound,queuedPlan,[gap])).toThrow(DomainError);
 });
 it("strictly validates TaskEvent and TaskEventIntent envelopes without invoking accessors",()=>{
  const validEvent={...event};
  expect(validateTaskEvent(validEvent,0).sequence).toBe(1);
  let eventGetterCalls=0;
  const getterEvent=Object.defineProperty({...event},"actorType",{get(){eventGetterCalls+=1;return "system";},enumerable:true});
  expect(()=>validateTaskEvent(getterEvent as any,0)).toThrow(DomainError);
  expect(eventGetterCalls).toBe(0);
  expect(()=>validateTaskEvent({...event,unexpected:true} as any,0)).toThrow(DomainError);
  expect(()=>validateTaskEvent({...event,[Symbol("extra")]:true} as any,0)).toThrow(DomainError);
  expect(()=>validateTaskEvent(Object.defineProperty({...event},"hidden",{value:true,enumerable:false}) as any,0)).toThrow(DomainError);

  const validIntent=createTaskWithEventIntent(scope(),actor).eventIntent;
  expect(validateTaskEventIntent(validIntent).type).toBe("task.created");
  let intentGetterCalls=0;
  const getterIntent=Object.defineProperty({...validIntent},"actorType",{get(){intentGetterCalls+=1;return "principal";},enumerable:true});
  expect(()=>validateTaskEventIntent(getterIntent as any)).toThrow(DomainError);
  expect(intentGetterCalls).toBe(0);
  expect(()=>validateTaskEventIntent({...validIntent,unexpected:true} as any)).toThrow(DomainError);
  expect(()=>validateTaskEventIntent({...validIntent,[Symbol("extra")]:true} as any)).toThrow(DomainError);
  expect(()=>validateTaskEventIntent(Object.defineProperty({...validIntent},"hidden",{value:true,enumerable:false}) as any)).toThrow(DomainError);
 });

 it("validates both Task aggregates before comparing immutable scope",()=>{
  const before=task();
  const after=transitionTask(before,{to:"planning",expectedRevision:0,at:ts,reason:"begin planning"});
  expect(()=>assertTaskScopeUnchanged(before,after)).not.toThrow();

  let beforeGetterCalls=0;
  const unsafeBefore=Object.defineProperty({...before},"accountId",{get(){beforeGetterCalls+=1;return before.accountId;},enumerable:true});
  expect(()=>assertTaskScopeUnchanged(unsafeBefore as any,after)).toThrow(DomainError);
  expect(beforeGetterCalls).toBe(0);

  let afterGetterCalls=0;
  const unsafeAfter=Object.defineProperty({...after},"requestDigest",{get(){afterGetterCalls+=1;return after.requestDigest;},enumerable:true});
  expect(()=>assertTaskScopeUnchanged(before,unsafeAfter as any)).toThrow(DomainError);
  expect(afterGetterCalls).toBe(0);

  expect(()=>assertTaskScopeUnchanged(before,{...after,unexpected:true} as any)).toThrow(DomainError);
  expect(()=>assertTaskScopeUnchanged(before,{...after,[Symbol("extra")]:true} as any)).toThrow(DomainError);
 });

 it("validates Task aggregates before comparing event-intent transitions",()=>{
  const before=task();
  const transitioned=transitionTask(before,{to:"planning",expectedRevision:0,at:ts,reason:"begin planning"});
  let transitionGetterCalls=0;
  const unsafeTransition=Object.defineProperty({...transitioned},"lastEventSequence",{get(){transitionGetterCalls+=1;return transitioned.lastEventSequence;},enumerable:true});
  expect(()=>createTaskTransitionEventIntent(before,unsafeTransition as any,"begin planning",{...actor,occurredAt:ts})).toThrow(DomainError);
  expect(transitionGetterCalls).toBe(0);

  const activePlan=activateExecutionPlan(plan(),undefined,ts);
  const activatedTask=activateTaskPlan(transitioned,activePlan,transitioned.revision,ts);
  let activationGetterCalls=0;
  const unsafeActivation=Object.defineProperty({...activatedTask},"lastEventSequence",{get(){activationGetterCalls+=1;return activatedTask.lastEventSequence;},enumerable:true});
  expect(()=>createTaskPlanActivatedEventIntent(transitioned,unsafeActivation as any,activePlan,{...actor,occurredAt:ts})).toThrow(DomainError);
  expect(activationGetterCalls).toBe(0);
 });
 it("strictly validates full and partial TaskEvent contexts before reading fields",()=>{
  const fullContext={...actor,occurredAt:ts};
  expect(createTaskCreatedEventIntent(task(),fullContext).type).toBe("task.created");
  let fullGetterCalls=0;
  const getterFullContext=Object.defineProperty({...fullContext},"actorReference",{get(){fullGetterCalls+=1;return "p-1";},enumerable:true});
  expect(()=>createTaskCreatedEventIntent(task(),getterFullContext as any)).toThrow(DomainError);
  expect(fullGetterCalls).toBe(0);
  expect(()=>createTaskCreatedEventIntent(task(),{...fullContext,unexpected:true} as any)).toThrow(DomainError);
  expect(()=>createTaskCreatedEventIntent(task(),{...fullContext,[Symbol("extra")]:true} as any)).toThrow(DomainError);
  expect(()=>createTaskCreatedEventIntent(task(),Object.defineProperty({...fullContext},"hidden",{value:true,enumerable:false}) as any)).toThrow(DomainError);

  expect(createTaskWithEventIntent(scope(),actor).eventIntent.type).toBe("task.created");
  let partialGetterCalls=0;
  const getterPartialContext=Object.defineProperty({...actor},"actorType",{get(){partialGetterCalls+=1;return "principal";},enumerable:true});
  expect(()=>createTaskWithEventIntent(scope(),getterPartialContext as any)).toThrow(DomainError);
  expect(partialGetterCalls).toBe(0);
  expect(()=>createTaskWithEventIntent(scope(),{...actor,unexpected:true} as any)).toThrow(DomainError);
  expect(()=>createTaskWithEventIntent(scope(),{...actor,[Symbol("extra")]:true} as any)).toThrow(DomainError);
  expect(()=>createTaskWithEventIntent(scope(),Object.defineProperty({...actor},"hidden",{value:true,enumerable:false}) as any)).toThrow(DomainError);

  const planning=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"begin"});
  expect(transitionTaskWithEventIntent(planning,{to:"failed",expectedRevision:1,at:ts,reason:"stop"},actor).eventIntent.type).toBe("task.status_changed");
  expect(()=>transitionTaskWithEventIntent(planning,{to:"failed",expectedRevision:1,at:ts,reason:"stop"},getterPartialContext as any)).toThrow(DomainError);
  expect(partialGetterCalls).toBe(0);
 });



});
