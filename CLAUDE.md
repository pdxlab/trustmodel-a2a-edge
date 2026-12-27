# trustmodel-a2a-edge — Claude Code Context

## Repository
- **Org:** pdxlab
- **Stack:** TypeScript · Node.js ≥22.12 · npm workspaces · Vitest · tsc
- **Role:** A2A client-onboarding edge layer for TrustModel (EPIC TRUS-2813). Two published packages: `@trustmodel/a2a-edge` (runtime library) and `@trustmodel/a2a-edge-init` (CLI scaffolder). Customers import the runtime into their edge function; the scaffolder (`npx @trustmodel/a2a-edge-init`) generates a working edge function for local / Vercel / Cloudflare / Lambda / GCP deploy targets.
- **Primary branch:** main
- **Prod deploy:** npm publish from CI — `@trustmodel/a2a-edge` and `@trustmodel/a2a-edge-init` are published to npm. No server-side deploy; this is a library/CLI.

## Architecture
The workspace contains two packages under `packages/`. `a2a-edge` wraps `@a2a-js/sdk` to serve the A2A agent card, handle JSON-RPC tasks via `createA2AHandler` (Express) or `createA2AFetchHandler` (Fetch API / Cloudflare Workers / Vercel), and HMAC-sign outbound webhook events pushed to TrustModel (`pushWebhookEvent`). The HMAC pattern is `HMAC-SHA256(timestamp + "." + body)` with headers `x-trustmodel-a2a-signature`, `x-trustmodel-a2a-timestamp`, and `x-trustmodel-a2a-connection-id` — mirroring `aurora-gateway`'s webhook dispatch contract. `a2a-edge-init` holds per-deploy-target templates under `packages/a2a-edge-init/templates/` (local, vercel, cloudflare, lambda, gcp) and per-framework sub-templates under `_frameworks/`.

## Development Conventions
- Branch naming: `feature/TRUS-NNNN-short-description` · `fix/TRUS-NNNN-...` · `chore/...`
- PRs required — do not push directly to main
- No secrets in code — `webhookSecret`, `apiKey`, and connection IDs come from env vars at runtime; never hardcode in templates or tests
- No Co-Authored-By: Claude trailers in commits
- No AI footer in PR bodies
- Only hashed identifiers (SHA-256 of input/output text) are transmitted in webhook events — never raw prompt/response content

## Key Commands
```bash
npm install          # install all workspace deps
npm run typecheck    # tsc --noEmit across both packages
npm run test         # vitest run across both packages
npm run build        # tsc → dist/ for both packages
npm run dev          # tsc --watch (per-package)
```

## Do Not
- Commit `.env` files, API keys, webhook secrets, or connection IDs
- Include real agent input/output text in webhook payloads or test fixtures — use hashes or synthetic data
- Add speculative abstractions beyond what the task requires
- Push directly to main (PR required)
- Cross aurora-gateway's webhook HMAC wire contract without coordinating — both sides must match
