# trustmodel-a2a-edge — Persistent Memory

## Key Architecture Decisions
- HMAC wire contract is `HMAC-SHA256(timestamp + "." + body)` with three headers (`x-trustmodel-a2a-signature`, `x-trustmodel-a2a-timestamp`, `x-trustmodel-a2a-connection-id`). This mirrors `aurora-gateway/shadow_discovery/webhook_dispatch.py` — both sides MUST stay in sync.
- Raw agent input/output is never transmitted; only SHA-256 hashes (`inputHash`, `outputHash`) go in webhook events. This is a deliberate privacy/compliance boundary — do not relax it.
- Two handler entry points by design: `createA2AHandler` (Express middleware) and `createA2AFetchHandler` (Fetch API for Cloudflare Workers / Vercel / Lambda). Keep both in parity when adding features.

## Critical Conventions
- Webhook push is fire-and-forget — errors must be caught and logged to stderr, never re-thrown. TrustModel availability must never block the A2A JSON-RPC response to the caller.
- Templates under `packages/a2a-edge-init/templates/` are user-facing generated code. Treat them as a public API surface — breaking changes require a semver bump.
- `@a2a-js/sdk` is the upstream A2A protocol implementation — do not reimplement protocol primitives; wrap them.

## Related Repos
- `pdxlab/aurora-gateway` — TrustModel backend API; owns the `/v1/a2a/events/` webhook receiver and the `A2AConnection` model that generates `connectionId` + `webhookSecret`
- `pdxlab/trustmodel-python-sdk` — Python SDK (`trustmodel` on PyPI); sister distribution channel, same TrustModel platform
- `pdxlab/trustmodel-mcp-server` — MCP server (`@trustmodel/mcp-server` on npm); parallel agent integration path (MCP vs A2A)
