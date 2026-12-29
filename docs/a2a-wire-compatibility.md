# Pinned synchronous wire profile

TRUS-2814 / TRUS-2838 / TRUS-2968. SDK: exactly `@a2a-js/sdk@1.3.0`.
Specification: <https://a2a-protocol.org/v1.0.0/specification/>.

Send `A2A-Version: 1.0` and JSON-RPC `SendMessage` to the advertised `/a2a/v1` endpoint. Responses contain
`result.message`, canonical named roles and flattened JSON Parts. Handlers receive
SDK Message/Part models; use `readText`, `textPart` and `dataPart` rather than
serializing generated models yourself. Both Express and Fetch use the same codec.

On strict `/a2a/v1`, missing/empty version headers mean **0.3** and are rejected
because this endpoint advertises 1.0 only. On `/a2a`, true 0.3 requests are supported. Legacy clients must use
`message/send`, `kind: message`, role `user`, and text/data Parts with their `kind`
discriminator. Legacy responses are bare Messages with role `agent`. Unknown
versions fail with VersionNotSupportedError. No automatic downgrade is performed. The original `/a2a` path also retains a
deprecated pre-release compatibility shim for headerless `SendMessage` and numeric
role `message/send` clients, returning their original bare numeric-role response.
That shim is not advertised as a conformant 1.0 endpoint. New clients must use the
strict advertised endpoint and version header.
Discovery returns the corresponding card shape and `Vary: A2A-Version`.

This is a synchronous, standalone Message adapter. Its internal telemetry `taskId`
is not exposed as a resumable protocol Task. Referencing an unknown protocol task
fails before handler execution. Persistent task lifecycle/polling belongs to
TRUS-2969. Streaming/push are not advertised. Legacy file Parts are not supported.
This is not a claim that the complete TRUS-2838 task/security/extension matrix passes.

`npm run typecheck`, `npm test` and `npm run build` validate the workspace.
`wire.test.ts` runs canonical serialization, version rejection, malformed JSON,
legacy shapes, phantom task rejection, Agent Card and **official SDK client** checks
against both Express and Fetch. Test data is synthetic; no cloud scoring is invoked.
The independent SDK serialization/client acts as the positive oracle, rather than
testing only whether our own client agrees with our own server.

## Review and CI (TRUS-2814 / TRUS-2838)

Edge CI runs typecheck, tests and build on Node 24 with the lockfile. The private
central Argus engine cannot be consumed directly as an action by this public
repository. Full review therefore runs on an isolated review branch in the
private central engine repository, using the existing organization-approved
OIDC identity and a pinned engine plus generic upstream policy. No Edge
application code executes with Azure access. The report and exact reviewed SHA
are inspected before publishing a result on this PR; an incomplete report is
never a passing review. This review branch is not merged or deployed.

Local Azure Contributor access does not grant model inference or role-assignment
rights. The central review uses existing approved access without adding an API
key or broadening the local user's Azure permissions.

## 0.2.0 migration (TRUS-2814)

Runtime and scaffolder advance to 0.2.0; generated projects require ^0.2.0.
Use the advertised native endpoint with A2A-Version: 1.0 and named ROLE_USER;
numeric pre-release roles are accepted only by the original headerless shim.
TaskContext.taskId is an internal per-execution telemetry UUID, not an echoed or
resumable protocol Task ID. Use contextId for conversation correlation. Task
references are rejected before execution on native, legacy and shim routes.

A configured trustmodel.apiKey now enforces inbound Authorization: Bearer on
both task paths. Cards advertise the enforced bearer requirement. Missing/wrong
credentials return HTTP 401. Declared authentication that the runtime cannot
enforce fails at handler construction; only configured scopeless HTTP bearer
requirements are supported by the built-in authentication path.

Agent execution errors return a generic safe client response. Server-side
onTaskError receives only a stable diagnostic code, internal execution UUID,
allowlisted error class (no caller-derived context); the default emits those same
fields to console.error. Neither path copies raw exception messages, stacks,
inputs or outputs. Existing HMAC webhook authentication is unchanged.

## Staged upgrade to 0.2.0 (TRUS-2814)

This is a pre-1.0 breaking upgrade. Existing ^0.1.0 installs do not automatically
select ^0.2.0. Upgrade callers before deploying the 0.2.0 runtime:

1. Inventory callers of both /a2a and /a2a/v1. If trustmodel.apiKey is configured,
   configure every caller (including probes and custom integrations) to send
   Authorization: Bearer using that same secret from its secret manager. Gateway
   A2A connections already send their configured api_key; verify it matches.
2. Confirm authenticated callers work against the existing deployment. Never
   copy keys into cards, logs or source. Do not remove the configured key to
   preserve previously unauthenticated traffic.
3. Deploy 0.2.0 to a canary. Check both paths: a valid bearer reaches the handler;
   missing/wrong credentials return HTTP 401 without invoking the agent. Card
   discovery/health probes remain public and do not prove task authorization.
4. Retest discovery, then move native callers to the advertised /a2a/v1 endpoint
   with A2A-Version: 1.0. Monitor 401s during rollout and repair caller credentials
   before expanding deployment. Pause rollout if a caller is not ready.

The headerless /a2a shim preserves the old response envelope/role, but no longer
returns taskId. It does not create or resume Tasks. Use contextId for conversation
correlation. Execution failures expose only error.data.executionId: a fresh public
support reference also present in safe diagnostics, separate from the private
telemetry taskId. No raw error details or internal task IDs are returned.

RPC migration: explicit null IDs remain supported. The private headerless shim
preserves missing IDs as null responses. Native requests require an ID; omitted-ID
notifications are unsupported and rejected without executing the agent.
