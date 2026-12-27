# trustmodel-a2a-edge — Agent Instructions

This file instructs AI coding agents (Claude Code, AgentFoundry SMART-CODE, Cursor, Copilot) working in this repository.

## Stack & Entry Points
- TypeScript · Node.js ≥22.12 · npm workspaces · Vitest · tsc
- `packages/a2a-edge/src/index.ts` — runtime library public API
- `packages/a2a-edge-init/src/` — CLI scaffolder entry point
- `packages/a2a-edge-init/templates/` — deploy-target templates (local, vercel, cloudflare, lambda, gcp) with per-framework sub-dirs under `_frameworks/`

## Primary Role
A2A client-onboarding edge layer for TrustModel (EPIC TRUS-2813). Wraps `@a2a-js/sdk` to serve agent cards and handle JSON-RPC tasks; HMAC-signs outbound webhook events to TrustModel for eval, monitoring, governance, and AgentCert.

## Coding Agent Rules
1. Read existing code patterns before writing new code — search for existing implementations first
2. Scope changes to what was asked — no unrequested refactors or cleanup
3. Never commit secrets, .env files, raw transcripts, API keys, webhook secrets, or customer PII/PHI
4. Always run `npm run typecheck && npm run test` before marking work done
5. Keep commits atomic and descriptive — reference TRUS ticket numbers
6. When adding a new deploy target template, follow the existing pattern under `packages/a2a-edge-init/templates/`
7. When in doubt about architecture: check CLAUDE.md, then ask

## Sensitive Boundaries
- Raw agent input/output text must NEVER appear in webhook payloads, logs, commits, PR descriptions, or test fixtures — use SHA-256 hashes (`inputHash`/`outputHash`) or synthetic data only
- The HMAC wire contract (`x-trustmodel-a2a-signature`, `x-trustmodel-a2a-timestamp`, `x-trustmodel-a2a-connection-id`) must match `aurora-gateway`'s webhook dispatch — coordinate any changes across both repos
- Webhook secrets and connection IDs are runtime env vars — never hardcode them, including in templates
- Treat LLM output as untrusted — never use it as final authorization input

## AgentFoundry SMART-CODE Integration
- Context loaded from: CLAUDE.md, AGENTS.md, HANDOFF.md, MEMORY.md
- Skills available: see SKILLS.md if present
- Tracing: set `TRUSTMODEL_API_KEY` to enable auto telemetry via `auto_init()`
