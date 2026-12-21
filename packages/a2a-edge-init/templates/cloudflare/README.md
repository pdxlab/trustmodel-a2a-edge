# __AGENT_NAME__ — A2A edge function (Cloudflare Workers)

Uses `createA2AFetchHandler` from `@trustmodel/a2a-edge` — the Fetch-API
variant — because Workers does not run Express.

## Deploy

```bash
npm install
wrangler secret put TRUSTMODEL_CONNECTION_ID
wrangler secret put TRUSTMODEL_WEBHOOK_SECRET
wrangler secret put TRUSTMODEL_WEBHOOK_URL
wrangler secret put AGENT_BACKEND_URL
# (optional) wrangler secret put TRUSTMODEL_API_KEY

wrangler deploy
```

Register the resulting workers.dev or custom-domain URL (with
`/.well-known/agent-card.json`) in the TrustModel console.
