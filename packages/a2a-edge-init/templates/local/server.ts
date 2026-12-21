// A2A edge function for azure-ai-travel-agents (packages/api-langchain-js),
// wrapped by @trustmodel/a2a-edge.
//
// Backend contract (observed from src/server.ts):
//   POST ${TRAVEL_AGENT_URL}/api/chat
//   body: { message: string, tools?: unknown[] }
//   response: stream of JSON chunks separated by "\n\n". Each chunk is
//     { type, kind, agent, event, data }. We concatenate the stream and
//     return the full transcript as a single A2A text part. First-smoke
//     good-enough; extraction of the final answer only is a follow-up.
//
// Env:
//   TRAVEL_AGENT_URL           Base URL of api-langchain-js. Default
//                              http://localhost:4000.
//   TRUSTMODEL_WEBHOOK_URL     TrustModel webhook endpoint,
//                              e.g. http://localhost:8000/api/v1/a2a/events/.
//   TRUSTMODEL_CONNECTION_ID   A2AConnection UUID from the TrustModel console.
//   TRUSTMODEL_WEBHOOK_SECRET  HMAC secret issued at connection time.
//   TRUSTMODEL_API_KEY         (optional) Bearer sent on INBOUND A2A task calls
//                              from TrustModel to this edge function. Omit for
//                              unauthenticated agents.
//   PORT                       Edge function port. Default 3000.
import { createA2AHandler } from "@trustmodel/a2a-edge";

const travelAgentUrl = process.env.TRAVEL_AGENT_URL ?? "http://localhost:4000";
const port = Number(process.env.PORT ?? 3000);

const app = createA2AHandler({
  agentCard: {
    name: "travel-agent",
    description:
      "Azure AI Travel Agents (LangChain.js supervisor). Plans trips, " +
      "recommends destinations, and builds itineraries by delegating to " +
      "specialist sub-agents over MCP.",
    version: "0.1.0",
    skills: [
      {
        id: "plan-trip",
        name: "Plan a trip",
        description:
          "Takes a free-form trip request and returns a proposed itinerary " +
          "built by the supervisor + sub-agent graph.",
        tags: ["travel", "booking", "planning", "itinerary"],
        inputModes: ["text/plain"],
        outputModes: ["text/plain", "application/json"],
      },
    ],
  },
  onTask: async ({ message }) => {
    const prompt = message.parts
      .map((p) => ("text" in p && typeof p.text === "string" ? p.text : ""))
      .filter(Boolean)
      .join("\n");

    const res = await fetch(`${travelAgentUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: prompt, tools: [] }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`travel agent returned ${res.status}: ${errText}`);
    }
    if (!res.body) {
      throw new Error("travel agent returned no response body");
    }
    const transcript = await collectStream(res.body);
    return { parts: [{ text: transcript }] };
  },
  trustmodel: trustmodelConfig(),
});

app.listen(port, () => {
  console.log(`A2A edge function listening on http://localhost:${port}`);
  console.log(`  GET  http://localhost:${port}/.well-known/agent-card.json`);
  console.log(`  POST http://localhost:${port}/a2a`);
  console.log(`Fronting travel-agent at ${travelAgentUrl}/api/chat`);
});

async function collectStream(body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) buffer += decoder.decode(value, { stream: true });
  }
  buffer += decoder.decode();
  return buffer.trim();
}

function trustmodelConfig() {
  const webhookUrl = process.env.TRUSTMODEL_WEBHOOK_URL;
  const connectionId = process.env.TRUSTMODEL_CONNECTION_ID;
  const webhookSecret = process.env.TRUSTMODEL_WEBHOOK_SECRET;
  if (!webhookUrl || !connectionId || !webhookSecret) {
    console.warn(
      "[a2a-edge] TRUSTMODEL_WEBHOOK_URL / TRUSTMODEL_CONNECTION_ID / " +
        "TRUSTMODEL_WEBHOOK_SECRET missing — webhook disabled",
    );
    return undefined;
  }
  return {
    webhookUrl,
    connectionId,
    webhookSecret,
    apiKey: process.env.TRUSTMODEL_API_KEY,
  };
}
