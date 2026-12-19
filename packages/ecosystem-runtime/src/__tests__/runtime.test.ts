import { describe,it,expect } from "vitest";
import { identifier,timestamp,createTask,transitionTask,createExecutionPlan,activateExecutionPlan,validatePlanGraph,transitionStep,recordAttempt,transitionAttempt,validateTaskEvent,evaluateTaskOutcome,classifyIdempotencyRequest,DomainError } from "../index.js";
const ts=timestamp("2026-12-19T10:00:00Z");
const id=<T extends string>(s:string,n:T)=>identifier(s,n);
const task=()=>createTask({id:id("task-1","TaskId"),principalId:id("p-1","PrincipalId"),accountId:id("a-1","AccountId"),createdAt:ts,requestDigest:"a".repeat(64)});
const requiredStep:any={id:"s1",key:"required",required:true,dependsOn:[],postconditions:["proof"],status:"succeeded"};
const event:any={id:"e-1",taskId:"task-1",sequence:1,type:"task.created",schemaVersion:1,actorType:"system",actorReference:"runtime",occurredAt:ts,recordedAt:ts,correlationId:"c-1",payload:{nested:{ok:true}},classification:"internal",aggregateRevision:0};
const plan=()=>createExecutionPlan({id:id("plan-1","PlanId"),taskId:id("task-1","TaskId"),version:1 as any,schemaVersion:1,createdAt:ts,steps:[{...requiredStep,id:id("step-1","StepId")}],provenanceDigest:"c".repeat(64)});
describe("Ecosystem Runtime pure domain",()=>{
 it("validates identifiers and canonical UTC timestamps",()=>{expect(()=>identifier(" bad","TaskId")).toThrow();expect(timestamp("2026-12-19T10:00:00Z")).toBe(ts);expect(()=>timestamp("19/12/2026")).toThrow();});
 it("creates immutable task and checks revision transitions",()=>{const t=task();expect(Object.isFrozen(t)).toBe(true);expect(transitionTask(t,{to:"planning",expectedRevision:0,at:ts,reason:"accepted"}).revision).toBe(1);expect(()=>transitionTask(t,{to:"succeeded",expectedRevision:0,at:ts,reason:"done"})).toThrow(DomainError);expect(()=>createTask({...({} as any),id:"bad id"})).toThrow();});
 it("rejects stale revisions and terminal mutation",()=>{const t=transitionTask(task(),{to:"planning",expectedRevision:0,at:ts,reason:"start"});expect(()=>transitionTask(t,{to:"queued",expectedRevision:0,at:ts,reason:"stale"})).toThrow();expect(()=>transitionTask(t,{to:"queued",expectedRevision:-1,at:ts,reason:"bad revision"})).toThrow();});
 it("validates graph, duplicate edges and deterministic topological order",()=>{const steps:any=[{id:"s2",key:"b",required:true,dependsOn:["s1"],postconditions:[],status:"pending"},{id:"s1",key:"a",required:true,dependsOn:[],postconditions:[],status:"pending"}];expect(validatePlanGraph(steps)).toEqual(["s1","s2"]);expect(()=>validatePlanGraph([{...steps[0],dependsOn:["missing"]},{...steps[1]}])).toThrow();expect(()=>validatePlanGraph([{...steps[0],dependsOn:["s1","s1"]},{...steps[1]}])).toThrow();expect(()=>validatePlanGraph([{...steps[0],id:"s1",dependsOn:["s2"]},{...steps[1],dependsOn:["s1"]}])).toThrow();});
 it("activates immutable plans with monotonic versions",()=>{const p=plan();expect(activateExecutionPlan(p,undefined,ts).activatedAt).toBe(ts);expect(()=>activateExecutionPlan(p,1,ts)).toThrow();expect(()=>createExecutionPlan({...({} as any),id:id("plan-2","PlanId"),taskId:id("task-1","TaskId"),version:0,schemaVersion:1,createdAt:ts,steps:[{...requiredStep,id:id("s2","StepId")}],provenanceDigest:"d".repeat(64)})).toThrow();});
 it("enforces step dependency prerequisites",()=>{const dependent:any={id:"s2",key:"b",required:true,dependsOn:["s1"],postconditions:[],status:"pending"};const prerequisite:any={id:"s1",key:"a",required:true,dependsOn:[],postconditions:[],status:"pending"};expect(()=>transitionStep(dependent,"ready",[prerequisite])).toThrow();expect(transitionStep(dependent,"ready",[{...prerequisite,status:"succeeded"}]).status).toBe("ready");});
 it("rejects success without verified required postconditions and handles optional steps",()=>{
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:false}})).toThrow();
  expect(evaluateTaskOutcome([requiredStep],{postconditionsVerified:{proof:true}})).toBe("succeeded");
  expect(()=>evaluateTaskOutcome([requiredStep],{postconditionsVerified:Object.create({proof:true})})).toThrow();
  expect(()=>evaluateTaskOutcome([{...requiredStep,required:false,status:"pending",postconditions:[]}],{postconditionsVerified:{}})).toThrow();
  expect(evaluateTaskOutcome([{...requiredStep,required:false,postconditions:[]}],{postconditionsVerified:{}})).toBe("succeeded");
  expect(evaluateTaskOutcome([requiredStep,{...requiredStep,id:"s2",required:false,status:"failed"}],{postconditionsVerified:{proof:true}})).toBe("succeeded");
  expect(evaluateTaskOutcome([{...requiredStep,status:"failed"}],{postconditionsVerified:{proof:false}})).toBe("failed");
 });
 it("classifies idempotent replay and rejects key reuse with a different digest",()=>{const base:any={accountId:id("a-1","AccountId"),principalId:id("p-1","PrincipalId"),key:id("key-1","IdempotencyKey"),requestDigest:"a".repeat(64)};expect(classifyIdempotencyRequest(base)).toBe("new");expect(classifyIdempotencyRequest(base,base)).toBe("replay");expect(()=>classifyIdempotencyRequest({...base,requestDigest:"b".repeat(64)},base)).toThrow(DomainError);expect(classifyIdempotencyRequest({...base,principalId:id("p-2","PrincipalId")},base)).toBe("new");});
 it("requires sequential Attempt ordinals and exact Task Plan Step binding",()=>{const a:any={id:id("at-1","AttemptId"),taskId:id("task-1","TaskId"),planId:id("plan-1","PlanId"),planVersion:1,stepId:id("step-1","StepId"),ordinal:1,status:"created",createdAt:ts,updatedAt:ts};expect(recordAttempt(a,[],plan()).ordinal).toBe(1);expect(()=>recordAttempt({...a,id:id("at-2","AttemptId"),ordinal:3},[a],plan())).toThrow();expect(()=>recordAttempt({...a,taskId:id("task-2","TaskId")},[],plan())).toThrow();expect(transitionAttempt(a,"leased",ts).status).toBe("leased");});
 it("validates task event actor, correlation, sequence, schema and classification",()=>{
  expect(validateTaskEvent(event,0).sequence).toBe(1);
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
  expect(Object.isFrozen((validated.payload as any).nested)).toBe(true);
  expect(Object.isFrozen(event.payload)).toBe(false);
  expect(()=>validateTaskEvent({...event,payload:{value:undefined}},0)).toThrow();
  expect(()=>validateTaskEvent({...event,payload:{value:Number.NaN}},0)).toThrow();
  let deep:any={value:true};for(let i=0;i<10;i++)deep={nested:deep};
  expect(()=>validateTaskEvent({...event,payload:deep},0)).toThrow();
  expect(()=>validateTaskEvent({...event,payload:Object.create({inherited:true})},0)).toThrow();
 });
});
