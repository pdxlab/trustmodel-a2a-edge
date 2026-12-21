# __AGENT_NAME__ — A2A edge function (GCP Cloud Run)

## Deploy

```bash
# From this directory, builds the container with Cloud Build and deploys it.
gcloud run deploy __PACKAGE_NAME__ \
  --source=. \
  --region=us-central1 \
  --allow-unauthenticated \
  --set-env-vars=AGENT_BACKEND_URL=...,TRUSTMODEL_WEBHOOK_URL=... \
  --set-secrets=TRUSTMODEL_WEBHOOK_SECRET=a2a-webhook-secret:latest,TRUSTMODEL_CONNECTION_ID=a2a-connection-id:latest
```

Register the resulting Cloud Run URL (with `/.well-known/agent-card.json` suffix)
in the TrustModel console.
