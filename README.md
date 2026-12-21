# trustmodel-a2a-edge

Workspace for the A2A client-onboarding path to TrustModel (epic **TRUS-2813**).
A customer deploys a thin edge function that exposes their agent fleet over the
[A2A protocol](https://a2a-protocol.org/v1.0.0/specification/); TrustModel's
platform drives eval, monitoring, governance, and AgentCert against that
endpoint.

Two packages are published from here:

| Package | What it does |
|---|---|
| [`@trustmodel/a2a-edge`](packages/a2a-edge) | Runtime library. Imported by the generated edge function. Serves the agent card, handles A2A tasks over JSON-RPC, HMAC-signs outbound webhook events to TrustModel. |
| [`@trustmodel/a2a-edge-init`](packages/a2a-edge-init) | CLI scaffolder. `npx @trustmodel/a2a-edge-init` prompts for a deploy target (local / Vercel / Cloudflare / Lambda / GCP) and framework (LangChain / CrewAI / Kairos / raw HTTP), then writes a working edge function that imports `@trustmodel/a2a-edge`. |

## Dev

```bash
npm install         # installs both packages' deps (workspaces)
npm run typecheck   # tsc --noEmit for every package
npm run test        # vitest for every package
npm run build       # tsc for every package → dist/
```

## Status

- M1 (shipped): `@trustmodel/a2a-edge` runtime + `local` template.
- M2: CLI scaffolder, Vercel / Cloudflare Workers / AWS Lambda / GCP Cloud Run
  templates, SSE streaming, inline AGP policy annotation path (TRUS-2819).
