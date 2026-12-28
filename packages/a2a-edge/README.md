# @trustmodel/a2a-edge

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
