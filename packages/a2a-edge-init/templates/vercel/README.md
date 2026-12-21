# __AGENT_NAME__ — A2A edge function (Vercel)

Uses Vercel's Node runtime via the catch-all `api/[...a2a].ts`, so every
inbound path (card, JSON-RPC, health) routes through the same Express app.

## Deploy

```bash
npm install
vercel env add AGENT_BACKEND_URL
vercel env add TRUSTMODEL_WEBHOOK_URL
vercel env add TRUSTMODEL_CONNECTION_ID
vercel env add TRUSTMODEL_WEBHOOK_SECRET
vercel deploy --prod
```

Register the resulting Vercel URL (with `/.well-known/agent-card.json`) in
the TrustModel console.
