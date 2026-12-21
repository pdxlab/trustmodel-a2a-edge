# __AGENT_NAME__ — A2A edge function (AWS Lambda + API Gateway v2)

Uses `serverless-http` to run the `@trustmodel/a2a-edge` Express app inside a
Lambda handler. Deployed via SAM.

## Deploy

```bash
npm install
npm run build
sam build
sam deploy --guided \
  --parameter-overrides \
    AgentBackendUrl=https://... \
    TrustmodelWebhookUrl=https://app.trustmodel.ai/api/v1/a2a/events/ \
    TrustmodelConnectionId=... \
    TrustmodelWebhookSecret=...
```

Register the resulting HTTP API URL (with `/.well-known/agent-card.json`) in
the TrustModel console.
