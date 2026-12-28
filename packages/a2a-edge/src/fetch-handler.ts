// Fetch-API variant of createA2AHandler for runtimes that do NOT run Express:
// Cloudflare Workers, Vercel Edge Runtime, Deno Deploy, Bun Fetch.
//
// Mirrors handler.ts's route table and onTask contract but uses the Web
// standard Request / Response objects. Deliberately NOT a port of
// handler.ts's internals — the logic is small enough that duplicating it is
// cheaper than threading a framework-free abstraction underneath both. If
// the surface grows a third variant, revisit.

import { createHash, randomUUID } from "node:crypto";
import type { Message, Part } from "@a2a-js/sdk";
import { AGENT_CARD_PATH } from "@a2a-js/sdk";

import { decodeRequest, encodeReply, encodeCard, versionOf, versionError, compatibilityRequest, decodeCompatibility } from "./wire.js";
import { authorized, validateSecurity, runtimeAgentCard, reportTaskFailure } from "./runtime-security.js";
import type { A2AEdgeConfig, A2AWebhookEvent, TaskContext, TaskReply } from "./types.js";
import { newEventId, nowIsoTimestamp, pushWebhookEvent } from "./webhook.js";

/**
 * Returns a handler suitable for `export default { fetch: handler }` under
 * Cloudflare Workers, or as the handler function for Vercel Edge Runtime
 * / Deno Deploy / Bun.
 */
export function createA2AFetchHandler(
  config: A2AEdgeConfig,
): (request: Request) => Promise<Response> {
  validateSecurity(config);
  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (
      request.method === "GET" &&
      (url.pathname === `/${AGENT_CARD_PATH}` || url.pathname === "/.well-known/agent.json")
    ) {
      const endpoint = resolveEndpoint(url, request.headers.get("A2A-Version") === "1.0" ? "/a2a/v1" : "/a2a", config.trustmodel?.publicUrl);
      const card = runtimeAgentCard(config, endpoint);
      try { return json(encodeCard(card, versionOf(request.headers.get("A2A-Version"))), { headers: { Vary: "A2A-Version" } }); }
      catch { return json(versionError(null), { status: 400 }); }
    }
    if (request.method === "GET" && url.pathname === "/healthz") {
      return json({ status: "ok", agent: config.agentCard.name });
    }
    if (request.method === "POST" && ["/a2a", "/a2a/v1"].includes(url.pathname)) {
      return await handleTask(request, config);
    }
    return new Response("Not found", { status: 404 });
  };
}

async function handleTask(request: Request, config: A2AEdgeConfig): Promise<Response> {
  if (!authorized(request.headers.get("Authorization"), config)) {
    return json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(jsonRpcError(null, -32700, "Invalid JSON"));
  }
  const rpcId = extractRpcId(body);
  const compatibility = compatibilityRequest(body, request.headers.get("A2A-Version"), new URL(request.url).pathname);
  let version;
  let message: Message;
  try { version = versionOf(request.headers.get("A2A-Version"));
    if (new URL(request.url).pathname === "/a2a/v1" && version !== "1.0") return json(versionError(rpcId)); }
  catch { return json(versionError(rpcId)); }
  try { message = compatibility ? decodeCompatibility(body) : decodeRequest(body, version); }
  catch (error) { return json(error); }
  const taskId = randomUUID(); // Internal telemetry identifier, not a protocol Task.
  const contextId = message.contextId || randomUUID();
  const ctx: TaskContext = { message, taskId, contextId };
  const startedAt = Date.now();
  try {
    const reply = await config.onTask(ctx);
    const result = encodeReply(reply, contextId, randomUUID(), compatibility ? "1.0" : version);
    const response = json({ jsonrpc: "2.0", id: rpcId,
      result: compatibility ? { ...(result as {message: object}).message, role: 2 } : result });
    // Fire-and-forget. Under Workers, if the enclosing runtime provides
    // ExecutionContext, callers can waitUntil() this promise; here we just
    // let it hang off the event loop.
    if (config.trustmodel) {
      void pushCompletedEvent(ctx, reply, startedAt, config, request);
    }
    return response;
  } catch (err) {
    const executionId = randomUUID();
    reportTaskFailure(err, ctx, config, executionId);
    const message = "Agent execution failed";
    if (config.trustmodel) {
      void pushFailedEvent(ctx, message, startedAt, config, request);
    }
    return json({ ...jsonRpcError(rpcId, -32603, "Agent execution failed"), error: { code: -32603, message: "Agent execution failed", data: { executionId } } });
  }
}

function pushCompletedEvent(
  ctx: TaskContext,
  reply: TaskReply,
  startedAt: number,
  config: A2AEdgeConfig,
  request: Request,
): Promise<void> {
  const event: A2AWebhookEvent = {
    eventId: newEventId(),
    eventType: "task.completed",
    timestamp: nowIsoTimestamp(),
    taskId: ctx.taskId,
    contextId: ctx.contextId,
    agentName: config.agentCard.name,
    source: { url: config.trustmodel?.publicUrl ?? baseUrlFromRequest(request) },
    metrics: { latencyMs: Date.now() - startedAt },
    inputHash: hashParts(ctx.message.parts),
    outputHash: hashParts(reply.parts),
    metadata: reply.metadata,
  };
  return pushWebhookEvent(event, config.trustmodel!);
}

function pushFailedEvent(
  ctx: TaskContext,
  errMessage: string,
  startedAt: number,
  config: A2AEdgeConfig,
  request: Request,
): Promise<void> {
  const event: A2AWebhookEvent = {
    eventId: newEventId(),
    eventType: "task.failed",
    timestamp: nowIsoTimestamp(),
    taskId: ctx.taskId,
    contextId: ctx.contextId,
    agentName: config.agentCard.name,
    source: { url: config.trustmodel?.publicUrl ?? baseUrlFromRequest(request) },
    metrics: { latencyMs: Date.now() - startedAt },
    inputHash: hashParts(ctx.message.parts),
    error: { message: errMessage },
  };
  return pushWebhookEvent(event, config.trustmodel!);
}

function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  return new Response(JSON.stringify(data), { ...init, headers });
}

function jsonRpcError(id: string | number | null, code: number, msg: string) {
  return { jsonrpc: "2.0", id, error: { code, message: msg } };
}

function extractRpcId(body: unknown): string | number | null {
  if (body && typeof body === "object" && "id" in body) {
    const id = (body as { id: unknown }).id;
    if (typeof id === "string" || typeof id === "number") return id;
  }
  return null;
}

function resolveEndpoint(url: URL, path: string, publicUrl: string | undefined): string {
  if (publicUrl) return new URL(path, publicUrl).toString();
  return `${url.origin}${path}`;
}

function baseUrlFromRequest(request: Request): string {
  return new URL(request.url).origin;
}

function hashParts(parts: readonly Part[]): string | undefined {
  if (!parts || parts.length === 0) return undefined;
  const h = createHash("sha256");
  const SEP = "\u001e";
  parts.forEach((part, i) => {
    if (i > 0) h.update(SEP);
    if (part.content?.$case === "text") {
      h.update(part.content.value, "utf8");
    } else if ("text" in part && typeof part.text === "string") {
      h.update(part.text, "utf8");
    } else {
      h.update(JSON.stringify(part), "utf8");
    }
  });
  return h.digest("hex");
}
