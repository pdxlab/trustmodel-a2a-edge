# __AGENT_NAME__ — A2A edge function (local)

Wraps a local agent HTTP backend behind the A2A protocol so TrustModel can
run eval / monitoring / governance against it.

## Run

```bash
npm install
export AGENT_BACKEND_URL=http://localhost:4000
export TRUSTMODEL_WEBHOOK_URL=http://localhost:8000/api/v1/a2a/events/
export TRUSTMODEL_CONNECTION_ID=<uuid from the TrustModel console>
export TRUSTMODEL_WEBHOOK_SECRET=<the secret you set in the console>
npm run dev
```

## Verify

```bash
curl http://localhost:3000/.well-known/agent-card.json
```
