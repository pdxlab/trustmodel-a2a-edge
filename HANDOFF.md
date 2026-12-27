# trustmodel-a2a-edge — Handoff & Status

**Last updated:** 2026-12-26
**Branch:** main @ 0c5f06c

## Current Status
M1 shipped: `@trustmodel/a2a-edge` runtime (v0.1.0) with `local` deploy template. Latest fix (0c5f06c, TRUS-2814): `textPart`/`readText` helpers added and per-package `tsconfig` corrected.

M2 in progress: CLI scaffolder (`@trustmodel/a2a-edge-init`), additional deploy-target templates (Vercel, Cloudflare Workers, AWS Lambda, GCP Cloud Run), SSE streaming, and inline AGP policy annotation path (TRUS-2819).

## Open Work
- Open PRs: check with `gh pr list --repo pdxlab/trustmodel-a2a-edge`
- Open issues: check with `gh issue list --repo pdxlab/trustmodel-a2a-edge --state open`
- M2 deliverables: Vercel / Cloudflare / Lambda / GCP templates, SSE streaming, AGP policy annotation (TRUS-2819)

## Deployment
This repo publishes npm packages — no server deploy.
```bash
npm run build       # compile both packages to dist/
# publish via CI on tag push — do not manually npm publish
```
Both `@trustmodel/a2a-edge` and `@trustmodel/a2a-edge-init` are published to npm under the `@trustmodel` org scope.

## Next Steps
1. Complete Vercel and Cloudflare Workers templates under `packages/a2a-edge-init/templates/`
2. Implement SSE streaming in the runtime handler (TRUS-2819)
3. Add AGP policy annotation path to `A2AEdgeConfig` and propagate to webhook event
4. Publish `@trustmodel/a2a-edge-init` to npm once templates are complete
5. Add integration test fixture covering HMAC signature verification end-to-end

## Environment Variables Required
```
TRUSTMODEL_WEBHOOK_URL        # e.g. https://app.trustmodel.ai/v1/a2a/events/
TRUSTMODEL_CONNECTION_ID      # A2AConnection UUID from TrustModel console
TRUSTMODEL_WEBHOOK_SECRET     # HMAC shared secret from TrustModel console
TRUSTMODEL_API_KEY            # optional — bearer for inbound auth from TrustModel
```
