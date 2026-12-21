# A2A edge function — local template (LangChain)

Wraps a LangChain HTTP agent as an A2A agent so TrustModel can evaluate,
monitor, and govern it.

Pre-wired for [`azure-ai-travel-agents`](https://github.com/Azure-Samples/azure-ai-travel-agents)
(`packages/api-langchain-js`): expects `POST /api/chat` with
`{message, tools}` → streamed chunks separated by `\n\n`.

## Run (local smoke with aurora-gateway on :8000)

```bash
npm install

export TRAVEL_AGENT_URL=http://localhost:4000
export TRUSTMODEL_WEBHOOK_URL=http://localhost:8000/api/v1/a2a/events/
export TRUSTMODEL_CONNECTION_ID=<uuid from the console / Django admin>
export TRUSTMODEL_WEBHOOK_SECRET=whsec_test_at_least_32_chars_ok_?
npm run dev
```

Verify:

```bash
curl http://localhost:3000/.well-known/agent-card.json
curl -X POST http://localhost:3000/a2a \
     -H 'Content-Type: application/json' \
     -d '{"jsonrpc":"2.0","id":1,"method":"message/send","params":{"message":{"messageId":"m1","role":1,"parts":[{"text":"Weekend in Tokyo for two under $3k"}]}}}'
```

Then register the agent in TrustModel (`POST /api/v1/a2a/connections/`) with
the same webhook secret + api key, run `/test/`, then `/send-task/`, and watch
`last_event_at` tick on the `A2AConnection` row after each task completes.
