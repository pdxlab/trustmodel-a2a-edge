import { createHash, randomUUID } from "node:crypto";
import express, { type Express, type Request, type Response } from "express";
import type { Message, Part } from "@a2a-js/sdk";
import { AGENT_CARD_PATH } from "@a2a-js/sdk";

import { decodeRequest, encodeReply, encodeCard, versionOf, versionError, compatibilityRequest, decodeCompatibility } from "./wire.js";
import { authorized, validateSecurity, runtimeAgentCard, reportTaskFailure } from "./runtime-security.js";
import type { A2AEdgeConfig, A2AWebhookEvent, TaskContext, TaskReply } from "./types.js";
import { newEventId, nowIsoTimestamp, pushWebhookEvent } from "./webhook.js";

/**
 * Builds an Express app that serves the A2A protocol on behalf of the caller's
 * agent. Mount and `listen()` yourself; the runtime does not open sockets.
 *
 * ```ts
 * const app = createA2AHandler({
 *   agentCard: { name: "travel-agent", description: "...", version: "1.0.0" },
 *   onTask: async ({ message }) => ({ parts: [{ text: "ok" }] }),
 *   trustmodel: { webhookUrl: "...", webhookSecret: "...", apiKey: "..." },
 * });
 * app.listen(3000);
 * ```
 *
 * The returned app mounts:
 *   GET  /.well-known/agent-card.json  → the agent card
 *   GET  /.well-known/agent.json       → same (legacy path)
 *   POST /a2a                          → JSON-RPC 2.0 task endpoint
 *   GET  /healthz                      → liveness probe
 */
export function createA2AHandler(config: A2AEdgeConfig): Express {
  validateSecurity(config);
  const app = express();

  const taskEndpointPath = "/a2a";

  const serveCard = (req: Request, res: Response) => {
    const endpoint = resolveEndpoint(req, req.get("A2A-Version") === "1.0" ? "/a2a/v1" : taskEndpointPath, config.trustmodel?.publicUrl);
    const card = runtimeAgentCard(config, endpoint);
    try { res.set("Vary", "A2A-Version").json(encodeCard(card, versionOf(req.get("A2A-Version")))); }
    catch { res.status(400).json(versionError(null)); }
  };
  // `AGENT_CARD_PATH` from the SDK is ".well-known/agent-card.json" (no
  // leading slash). Express needs the leading slash to register an absolute
  // route — without it Express treats the path as relative and nothing
  // matches an inbound GET /.well-known/agent-card.json.
  app.get(`/${AGENT_CARD_PATH}`, serveCard);
  app.get("/.well-known/agent.json", serveCard);

  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok", agent: config.agentCard.name });
  });

  app.post([taskEndpointPath, "/a2a/v1"], (req, res, next) => {
    if (!authorized(req.get("Authorization"), config)) {
      res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "unauthorized" });
      return;
    }
    next();
  }, express.json({ limit: "1mb" }), async (req, res) => {
    await handleJsonRpcRequest(req, res, config);
  });

  app.use((error: unknown, _req: Request, res: Response, _next: import("express").NextFunction) => {
    const status = (error as { status?: number }).status;
    res.status(status === 413 ? 413 : 200).json(jsonRpcError(null,
      status === 413 ? -32600 : -32700, status === 413 ? "Request too large" : "Invalid JSON"));
  });
  return app;
}

async function handleJsonRpcRequest(
  req: Request,
  res: Response,
  config: A2AEdgeConfig,
): Promise<void> {
  if (!authorized(req.get("Authorization"), config)) {
    res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "unauthorized" });
    return;
  }
  const rpcId = extractRpcId(req.body);
  const compatibility = compatibilityRequest(req.body, req.get("A2A-Version"), req.path);
  let version;
  let message: Message;
  try {
    version = versionOf(req.get("A2A-Version"));
    if (req.path === "/a2a/v1" && version !== "1.0") { res.json(versionError(rpcId)); return; }
  } catch { res.json(versionError(rpcId)); return; }
  try { message = compatibility ? decodeCompatibility(req.body) : decodeRequest(req.body, version); }
  catch (error) { res.json(error); return; }
  const taskId = randomUUID(); // Internal telemetry identifier, not a protocol Task.
  const contextId = message.contextId || randomUUID();
  const ctx: TaskContext = { message, taskId, contextId };

  const startedAt = Date.now();
  try {
    const reply = await config.onTask(ctx);
    const result = encodeReply(reply, contextId, randomUUID(), compatibility ? "1.0" : version);
    res.json({ jsonrpc: "2.0", id: rpcId,
      result: compatibility ? { ...(result as {message: object}).message, role: 2 } : result });

    if (config.trustmodel) {
      void pushCompletedEvent(ctx, reply, startedAt, config, req);
    }
  } catch (err) {
    const executionId = randomUUID();
    reportTaskFailure(err, ctx, config, executionId);
    const message = "Agent execution failed";
    res.json({ ...jsonRpcError(rpcId, -32603, "Agent execution failed"), error: { code: -32603, message: "Agent execution failed", data: { executionId } } });
    if (config.trustmodel) {
      void pushFailedEvent(ctx, message, startedAt, config, req);
    }
  }
}

function pushCompletedEvent(
  ctx: TaskContext,
  reply: TaskReply,
  startedAt: number,
  config: A2AEdgeConfig,
  req: Request,
): Promise<void> {
  const event: A2AWebhookEvent = {
    eventId: newEventId(),
    eventType: "task.completed",
    timestamp: nowIsoTimestamp(),
    taskId: ctx.taskId,
    contextId: ctx.contextId,
    agentName: config.agentCard.name,
    source: { url: config.trustmodel?.publicUrl ?? absoluteBaseUrl(req) },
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
  req: Request,
): Promise<void> {
  const event: A2AWebhookEvent = {
    eventId: newEventId(),
    eventType: "task.failed",
    timestamp: nowIsoTimestamp(),
    taskId: ctx.taskId,
    contextId: ctx.contextId,
    agentName: config.agentCard.name,
    source: { url: config.trustmodel?.publicUrl ?? absoluteBaseUrl(req) },
    metrics: { latencyMs: Date.now() - startedAt },
    inputHash: hashParts(ctx.message.parts),
    error: { message: errMessage },
  };
  return pushWebhookEvent(event, config.trustmodel!);
}

function jsonRpcError(id: string | number | null, code: number, msg: string): object {
  return { jsonrpc: "2.0", id, error: { code, message: msg } };
}

function extractRpcId(body: unknown): string | number | null {
  if (body && typeof body === "object" && "id" in body) {
    const id = (body as { id: unknown }).id;
    if (typeof id === "string" || typeof id === "number") return id;
  }
  return null;
}

function resolveEndpoint(req: Request, path: string, publicUrl: string | undefined): string {
  if (publicUrl) return new URL(path, publicUrl).toString();
  return `${absoluteBaseUrl(req)}${path}`;
}

function absoluteBaseUrl(req: Request): string {
  const proto = (req.headers["x-forwarded-proto"] as string | undefined) ?? req.protocol;
  const host = req.headers.host ?? "localhost";
  return `${proto}://${host}`;
}

/**
 * Hashes the concatenation of text parts for a message. Data / file parts are
 * hashed as their JSON serialization. Returns undefined if there is nothing to
 * hash.
 */
function hashParts(parts: readonly Part[]): string | undefined {
  if (!parts || parts.length === 0) return undefined;
  const h = createHash("sha256");
  const SEP = "";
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
