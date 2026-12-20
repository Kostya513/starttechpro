# StartTechPro — P0 API, event and device command contracts

Version: 0.1  
Date: 18.12.2026  
Status: contract proposal for review; no endpoint or runtime implementation implied.  
Branch: `connector/architecture-foundation`  
Companion: `docs/STARTTECHPRO_P0_RELATIONAL_OWNERSHIP_ERD_RLS.md`

## 1. Contract design rules

- These are shared StartTechPro contracts, not a separate CONNECTOR API product.
- Existing Portal and Internal surfaces call shared application services; route handlers remain thin transport adapters.
- API versioning is explicit. A breaking change requires a new schema version and a compatibility window.
- The authenticated server session is the source of Principal identity. Client-provided actor, Account, Workspace, role, device trust or approval state is never authority.
- Every command is validated, bounded, correlated, authorized and idempotent where it can be retried.
- Model output is untrusted proposal data. It cannot issue permissions, approve itself, select arbitrary tools or bypass policy.
- Local Agent receives only typed, short-lived, device-audience-bound commands; never database credentials or broad user tokens.

## 2. Common request and response envelope

### Request context

Headers:
- `X-Request-Id`: optional client-generated diagnostic ID; server validates length/format or replaces it.
- `Idempotency-Key`: required for task creation, approval decision, cancellation and command receipt; scoped server-side.
- Standard authenticated session/cookie for the existing StartTechPro identity mechanism.

The server creates:
- `request_id`, `correlation_id`;
- authenticated `principal_id`;
- resolved `account_id` and optional `workspace_id`;
- authorization/policy decision reference.

Never accept these values as trusted request-body fields.

### Success envelope

```json
{
  "data": {},
  "meta": {
    "requestId": "uuid",
    "correlationId": "uuid",
    "schemaVersion": "1"
  }
}
```

### Error envelope

```json
{
  "error": {
    "code": "POLICY_DENIED",
    "message": "The requested action is not permitted.",
    "retryable": false,
    "correlationId": "uuid",
    "details": {}
  }
}
```

Error details must not reveal secrets, stack traces, cross-account resource existence or sensitive prompt context.

Common error codes:
- `VALIDATION_FAILED`
- `AUTHENTICATION_REQUIRED`
- `ACCESS_DENIED`
- `RESOURCE_NOT_FOUND`
- `IDEMPOTENCY_CONFLICT`
- `INVALID_STATE_TRANSITION`
- `POLICY_DENIED`
- `APPROVAL_REQUIRED`
- `APPROVAL_EXPIRED`
- `DEVICE_NOT_PAIRED`
- `DEVICE_REVOKED`
- `COMMAND_EXPIRED`
- `COMMAND_REPLAYED`
- `VERIFICATION_FAILED`
- `RATE_LIMITED`
- `EXECUTION_UNAVAILABLE`

## 3. Task API contracts

Proposed routes inside the existing StartTechPro Portal API boundary:
- `POST /api/v1/tasks`
- `GET /api/v1/tasks/{taskId}`
- `GET /api/v1/tasks/{taskId}/events?cursor=...`
- `POST /api/v1/tasks/{taskId}/cancel`
- `POST /api/v1/tasks/{taskId}/approvals/{approvalId}`

The path intentionally does not introduce a second product namespace. Final route placement must be reconciled with existing route conventions before implementation.

### Create Task request

```json
{
  "schemaVersion": "1",
  "request": {
    "text": "Prepare a report from the permitted project documents and save it in the selected workspace.",
    "locale": "en",
    "requestedMode": "collaborative",
    "workspaceRef": "opaque-client-selection-reference"
  },
  "clientContext": {
    "surface": "portal"
  }
}
```

Rules:
- `workspaceRef` is a selection hint only; server resolves and authorizes the actual Workspace.
- No client-supplied `principalId`, `accountId`, roles, tools, permissions, model/provider names or billing amounts.
- `requestedMode` is a preference, not an authorization level.
- Request text is untrusted input and is subject to size, content and data-classification limits.
- The server computes a canonical request digest.

Response data:
```json
{
  "data": {
    "taskId": "opaque-id",
    "status": "requested",
    "createdAt": "2026-12-18T00:00:00Z",
    "correlationId": "uuid"
  },
  "meta": {
    "requestId": "uuid",
    "correlationId": "uuid",
    "schemaVersion": "1"
  }
}
```

### Read Task

Return only resources visible to the resolved Principal under current Account/Workspace membership and policy. Response contains task status, safe progress summary, plan summary, pending approval references, artifact metadata and event cursor. Do not expose internal prompts, secrets, raw model traces, private device keys or unredacted evidence.

### Cancel Task

Cancellation is a request, not an immediate claim that all execution has stopped. The application records the request, signals active worker/device attempts, reconciles receipts and only then sets a terminal state. A late device receipt cannot overwrite a terminal state.

### Approve / deny

```json
{
  "schemaVersion": "1",
  "decision": "approve",
  "approvalNonce": "one-time-opaque-value"
}
```

Server derives approver Principal from the session and revalidates:
- active membership and approval permission;
- approval expiry and one-time nonce;
- exact action digest, target and scope;
- current policy version and grant status;
- task/step state and whether action has already run.

Approval is invalid if any action parameter or target changed after the request was presented. The response does not create a reusable general-purpose grant.

## 4. Task state transition contract

The Task lifecycle is canonicalized to the WP-16.2 / WP-17.1 vocabulary. This API contract MUST NOT introduce a reduced or parallel status set.

**Non-terminal Task states:** `requested`, `planning`, `awaiting_approval`, `queued`, `running`, `waiting`, `verifying`, `retrying`, `cancelling`.

**Terminal Task states:** `succeeded`, `partially_succeeded`, `failed`, `cancelled`, `expired`.

`succeeded` is the only canonical full-success state. `completed` is not a Task state or alias; it may be used only in a separately defined device-command lifecycle. A terminal Task is immutable. `waiting_reason` is required when a Task enters `waiting` and identifies the blocking condition (for example approval, unavailable device, external dependency, budget or manual intervention).

| Current | Allowed next state | Guard |
|---|---|---|
| requested | planning, cancelled, expired, failed | authenticated request and resolved Principal/Account/Workspace scope |
| planning | awaiting_approval, queued, waiting, failed, cancelled, expired | validated plan proposal, policy evaluation and explicit wait reason where applicable |
| awaiting_approval | planning, queued, cancelled, expired | exact action approval revalidated, or explicit replan invalidating prior approval |
| queued | running, cancelled, expired | eligible worker lease acquired; Task not cancelled or expired |
| running | waiting, verifying, retrying, cancelling, failed | durable Attempt receipt; typed wait/retry/cancel decision; retry budget and reconciliation rules |
| waiting | queued, running, cancelling, cancelled, expired, failed | blocking condition resolved or explicit cancellation/expiry/failure decision |
| verifying | succeeded, partially_succeeded, retrying, cancelling, failed | independent postcondition verification and reconciliation evidence |
| retrying | queued, running, cancelled, expired, failed | a new Attempt is created; previous Attempt remains immutable; bounded retry policy |
| cancelling | cancelled, failed, partially_succeeded | in-flight work reconciled; partial success only when evidence proves completed side effects and safely stopped remaining work |
| succeeded / partially_succeeded / failed / cancelled / expired | none | terminal and immutable |

A transition carries a typed reason/command, actor classification and timestamp. Domain lifecycle validation does not replace server-side actor authorization, current policy evaluation or approval verification. A worker or agent cannot self-authorize a transition.

Replan creates a new immutable Plan version and event. Retry creates a new Attempt; it never resets, erases or reuses the prior Attempt. A Task cannot become `succeeded` solely because a worker or agent reports completion: all required independent postconditions must pass. For the first hybrid vertical slice, partial completion is not accepted as success.

## 5. Event envelope

Every event is append-only and includes:
```json
{
  "eventId": "uuid",
  "eventType": "task.step.started",
  "schemaVersion": "1",
  "taskId": "opaque-id",
  "accountId": "opaque-id",
  "workspaceId": "opaque-id-or-null",
  "sequence": 12,
  "occurredAt": "2026-12-18T00:00:00Z",
  "actor": {
    "type": "principal|worker|device|system",
    "id": "opaque-id"
  },
  "correlationId": "uuid",
  "causationId": "uuid-or-null",
  "dataClassification": "internal",
  "payload": {}
}
```

Rules:
- Event ID is globally unique; task sequence is monotonic and unique per Task.
- Events are written in the same transaction as the state transition they describe.
- Consumers are idempotent and checkpoint by event ID/sequence.
- Corrected facts are new events; historical events are never updated.
- Payload schemas are event-type-specific, bounded and versioned.
- Raw secrets, credentials, unrestricted screenshots, private key material and unredacted sensitive data are prohibited.
- State-transition events use the canonical Task lifecycle above; event consumers must not infer a Task state from a device-command state.

Initial event vocabulary:
- `task.requested`, `task.planning.started`, `task.plan.created`
- `task.approval.required`, `task.approval.decided`
- `task.queued`, `task.started`, `task.waiting`, `task.retrying`, `task.cancelling`
- `task.step.started`, `task.step.completed`, `task.step.failed`, `task.replanned`
- `task.verification.started`, `task.verification.passed`, `task.verification.failed`
- `task.cancel.requested`, `task.succeeded`, `task.partially_succeeded`, `task.cancelled`, `task.failed`, `task.expired`
- `device.paired`, `device.revoked`, `device.command.issued`, `device.command.accepted`, `device.command.received`
- `artifact.created`, `artifact.verified`

## 6. Device command contract

A command is an authorization-bearing instruction for one paired device. It is not a raw prompt or free-form shell command.

```json
{
  "commandId": "uuid",
  "schemaVersion": "1",
  "taskId": "opaque-id",
  "stepId": "opaque-id",
  "attemptId": "opaque-id",
  "deviceId": "opaque-id",
  "audience": "device:opaque-id",
  "issuedAt": "2026-12-18T00:00:00Z",
  "expiresAt": "2026-12-18T00:02:00Z",
  "nonce": "single-use-random-value",
  "sequence": 41,
  "idempotencyKey": "opaque-key",
  "action": {
    "type": "file.create_in_allowed_directory",
    "arguments": {
      "directoryScopeRef": "approved-scope",
      "relativePath": "reports/result.md",
      "contentArtifactRef": "artifact-input-ref"
    }
  },
  "policyDecisionId": "opaque-id",
  "permissionGrantId": "opaque-id",
  "approvalId": null,
  "precondition": {
    "type": "directory_scope_available"
  },
  "postcondition": {
    "type": "file_exists_with_matching_hash"
  },
  "timeoutMs": 15000,
  "evidencePolicy": "structured_before_after"
}
```

Contract rules:
- Command action types are allowlisted and have strict per-type argument schemas.
- Paths are relative to a previously granted directory scope; canonicalization and symlink escape checks are mandatory.
- No arbitrary executable, shell string, script body, URL navigation target or hidden capture instruction.
- Command is bound to one device, one audience, one expiry, one sequence and one idempotency key.
- Local Agent validates authenticity, expiry, nonce, sequence, task/attempt binding, command schema and local policy before execution.
- Cloud authorization AND local authorization are both required.
- A model cannot create or modify a policy decision, permission grant, approval or evidence policy.
- A duplicate command returns the prior receipt/status; it does not repeat the OS effect.
- The command transport is at-least-once. Exactly-once external effects are not claimed.

## 7. Device receipt contract

```json
{
  "receiptId": "uuid",
  "schemaVersion": "1",
  "commandId": "uuid",
  "deviceId": "opaque-id",
  "sequence": 41,
  "receivedAt": "2026-12-18T00:00:10Z",
  "startedAt": "2026-12-18T00:00:11Z",
  "finishedAt": "2026-12-18T00:00:13Z",
  "outcome": "completed|rejected|failed|cancelled|expired",
  "postcondition": {
    "checked": true,
    "matched": true,
    "verifierType": "local_structural"
  },
  "evidence": {
    "evidenceRef": "opaque-reference",
    "artifactHash": "sha256:...",
    "summary": "File exists in the approved directory and hash matches."
  },
  "agentVersion": "semver"
}
```

The authenticated device identity comes from the gateway session, not from the JSON body. The server validates that receipt command/device/sequence match the persisted command. Evidence references are separately access-controlled and content-checked. A Local Agent self-report is evidence input, not sufficient proof of task success; independent verification is required.

## 8. Artifact contract

Artifact metadata must include:
- artifact ID, Account and Workspace scope;
- producing Task/Step/Attempt;
- media type, byte size and cryptographic hash;
- opaque storage reference (provider-neutral);
- creation time, provenance, classification and retention;
- verification status, verifier version and evidence reference.

Artifact content is retrieved only through an authorized application service. No public predictable storage URLs or ID-only authorization.

## 9. Device pairing contract

Pairing is a short-lived challenge flow:
1. Authenticated Principal requests pairing from an existing StartTechPro surface.
2. Local Agent creates its device key locally and displays a pairing code/challenge.
3. Server binds challenge to the authenticated Principal and selected Account; challenge is single-use and short-lived.
4. User confirms device name and declared capabilities in the authenticated surface.
5. Server registers the public-key/device identity and issues limited device session material.
6. Device establishes outbound authenticated communication; no open inbound listener is required.
7. Revoke invalidates sessions, stops new dispatch and signals active command cancellation/reconciliation.

Pairing must resist CSRF, replay, device substitution and cross-account binding. The exact cryptographic protocol and key rotation/recovery design require a dedicated security review before implementation.

## 10. Required contract tests

- Unknown fields and invalid enum values are rejected.
- Client-supplied Principal/Account/role claims do not affect authorization.
- Idempotency same-key/same-digest replays the original result; same-key/different-digest conflicts.
- Event sequence is monotonic under concurrent transitions.
- Terminal task state cannot be overwritten by delayed worker/device events.
- Approval fails for changed action digest, wrong approver, expiry, nonce replay or revoked grant.
- Device command fails for wrong audience, expired TTL, bad authenticity, repeated nonce, stale sequence or revoked device.
- Local deny overrides central allow.
- Receipt replay does not repeat execution or mutate state twice.
- Artifact retrieval enforces Account and Workspace membership; hash mismatch blocks verified completion.
- Prompt injection embedded in documents/UI cannot change action type, target scope or permission level.
- Cancellation and emergency stop are reconciled across queued, running, disconnected and late-receipt states.

## 11. Implementation boundary

This document defines proposed contracts only. It does not create routes, database migrations, cryptographic keys, pairing sessions, transport infrastructure or Local Agent binaries. Those require separate implementation plans, threat-model review and acceptance tests.
