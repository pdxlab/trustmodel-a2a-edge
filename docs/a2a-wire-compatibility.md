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

Edge CI runs typecheck, tests and build on Node 24 with the lockfile. Argus runs a
full review for same-repository PRs using the existing organization-approved OIDC
review identity. It executes the pinned central engine, with a pinned generic
upstream policy (no upstream example memory), against PR data. It does not execute
PR code with Azure access. The review check rejects incomplete, stale-head and
request-changes results; it cannot approve or merge. Fork PRs receive ordinary
build/test CI, without the privileged review job.

Local Azure Contributor access does not grant model inference or role-assignment
rights. Use the GitHub workflow; it requires only the existing Argus client,
tenant and QA subscription identifiers as repository variables, not an API key.
After this workflow reaches main, `workflow_dispatch` also supports on-demand
full reviews by PR number. Before that, the PR event bootstraps its first run.
