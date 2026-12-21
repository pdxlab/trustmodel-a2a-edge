# Changelog

All notable changes to `@trustmodel/a2a-edge` and `@trustmodel/a2a-edge-init`
are recorded here. Versions follow semver; before 1.0, a minor bump marks a
behaviour change.

## [Unreleased]

## [0.1.0] - 2026-12-20

### Added
- **`@trustmodel/a2a-edge`** — initial runtime library. `createA2AHandler()`
  mounts an Express app that serves the agent card at
  `/.well-known/agent-card.json` (and the legacy `/agent.json`), accepts A2A
  JSON-RPC `message/send` tasks at `POST /a2a`, and fires HMAC-SHA256 signed
  webhook events to a TrustModel endpoint on each task completion.
  Non-streaming only; SSE arrives in 0.2. See [TRUS-2814].
- **`@trustmodel/a2a-edge-init`** — package scaffolding + `local` template
  pre-wired for `azure-ai-travel-agents` (LangChain.js backend on
  `:4000`). CLI prompts and additional deploy targets (Vercel / Cloudflare
  Workers / AWS Lambda / GCP Cloud Run) land in 0.2.

[TRUS-2814]: https://predixtions.atlassian.net/browse/TRUS-2814
