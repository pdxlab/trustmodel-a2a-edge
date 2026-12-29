// TRUS-2814 / TRUS-2838: one wire boundary for Express and Fetch.
import { AgentCard, Message, Part } from "@a2a-js/sdk";
import { VersionNotSupportedError, toJsonRpcError } from "@a2a-js/sdk/errors";
import type { TaskReply } from "./types.js";

export type WireVersion = "1.0" | "0.3";
export function versionOf(header?: string | null): WireVersion {
  const version = header?.trim() || "0.3";
  if (version !== "1.0" && version !== "0.3") throw new VersionNotSupportedError();
  return version;
}
export function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id: typeof id === "string" || typeof id === "number" ? id : null,
    error: { code, message } };
}
export function versionError(id: unknown) {
  return { ...rpcError(id, 0, ""), error: toJsonRpcError(new VersionNotSupportedError()) };
}
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function decodeRequest(body: unknown, version: WireVersion): Message {
  if (!record(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string" || !body.method ||
      !(body.id === null || typeof body.id === "string" || (typeof body.id === "number" && Number.isFinite(body.id)))) {
    throw rpcError(record(body) ? body.id : null, -32600, "Invalid Request");
  }
  if (body.method !== (version === "1.0" ? "SendMessage" : "message/send")) {
    throw rpcError(body.id, -32601, "Method not supported");
  }
  const message = record(body.params) ? body.params.message : undefined;
  if (!record(message) || typeof message.messageId !== "string" || !message.messageId ||
      !Array.isArray(message.parts) || !message.parts.length ||
      !(version === "1.0" ? message.role === "ROLE_USER" : message.role === "user") ||
      (version === "0.3" && message.kind !== "message") ||
      message.parts.some(part => !validPart(part, version))) {
    throw rpcError(body.id, -32602, "Invalid message");
  }
  // This adapter answers synchronously without creating persistent Tasks. Never
  // invent a resumable task or execute a request claiming an unknown task ID.
  if (message.referenceTaskIds !== undefined && (
      !Array.isArray(message.referenceTaskIds) ||
      message.referenceTaskIds.some(id => typeof id !== "string" || !id))) {
    throw rpcError(body.id, -32602, "Invalid task references");
  }
  if (message.taskId || (Array.isArray(message.referenceTaskIds) && message.referenceTaskIds.length)) {
    throw rpcError(body.id, -32001, "Task not found");
  }
  if (message.contextId !== undefined && (typeof message.contextId !== "string" || !message.contextId)) {
    throw rpcError(body.id, -32602, "Invalid contextId");
  }
  try {
    return Message.fromJSON({ ...message, role: message?.role === 1 ? "ROLE_USER" : message?.role,
      parts: message.parts.map(part => fromWirePart(part as Record<string, unknown>, version)) });
  } catch {
    throw rpcError(body.id, -32602, "Invalid message encoding");
  }
}

function validPart(part: unknown, version: WireVersion): boolean {
  if (!record(part)) return false;
  if (version === "0.3") return (part.kind === "text" && typeof part.text === "string") ||
    (part.kind === "data" && record(part.data));
  const keys = ["text", "data", "raw", "url"].filter(key => key in part);
  return keys.length === 1 && (keys[0] === "data" ? part.data !== undefined : typeof part[keys[0]!] === "string");
}
function fromWirePart(part: Record<string, unknown>, version: WireVersion) {
  if (version === "0.3" && !["text", "data"].includes(String(part.kind))) throw new Error("Unsupported legacy part");
  return part;
}
function encodePart(part: Part): Record<string, unknown> {
  // Retain the existing convenience of plain JSON parts as well as SDK models.
  const native = "content" in part ? part : Part.fromJSON(part);
  return Part.toJSON(native) as Record<string, unknown>;
}
export function encodeReply(reply: TaskReply, contextId: string, messageId: string, version: WireVersion) {
  const parts = reply.parts.map(encodePart);
  const message = { messageId, contextId, role: "ROLE_AGENT", parts, metadata: reply.metadata };
  return version === "1.0" ? { message } : { ...message, kind: "message", role: "agent",
    parts: parts.map(part => ({ ...part, kind: "text" in part ? "text" : "data" })) };
}

export function encodeCard(card: AgentCard, version: WireVersion) {
  const canonical = AgentCard.toJSON(card) as Record<string, unknown>;
  if (version === "1.0") return canonical;
  const securitySchemes: Record<string, unknown> = {};
  const legacyTypes: Record<string, string> = { httpAuthSecurityScheme: "http", oauth2SecurityScheme: "oauth2",
    openIdConnectSecurityScheme: "openIdConnect", apiKeySecurityScheme: "apiKey", mtlsSecurityScheme: "mutualTLS" };
  for (const [name, value] of Object.entries(canonical.securitySchemes as Record<string, Record<string, unknown>> || {})) {
    const field = Object.keys(value).find(key => key in legacyTypes);
    if (!field || !record(value[field])) throw new Error("Unsupported legacy security scheme");
    securitySchemes[name] = { type: legacyTypes[field], ...value[field] };
  }
  return { ...canonical, protocolVersion: "0.3", url: card.supportedInterfaces[0]?.url,
    preferredTransport: "JSONRPC", supportedInterfaces: undefined, securityRequirements: undefined,
    securitySchemes,
    security: card.securityRequirements.map(requirement => Object.fromEntries(
      Object.entries(requirement.schemes).map(([name, scopes]) => [name, scopes.list]))),
  };
}

// Pre-release clients used hybrid messages on /a2a without a version header.
// Keep that migration shim off the advertised native endpoint entirely.
export function compatibilityRequest(body: unknown, header: string | null | undefined, path: string): boolean {
  if (header?.trim() || path !== "/a2a" || !record(body)) return false;
  const message = record(body.params) && record(body.params.message) ? body.params.message : {};
  return body.method === "SendMessage" || (body.method === "message/send" && message.role === 1);
}
export function decodeCompatibility(body: unknown): Message {
  const value = body as {id?: unknown; params?: {message?: Record<string, unknown>}};
  const message = value?.params?.message;
  return decodeRequest({ ...(body as object), id: value.id ?? null, method: "SendMessage", params: {message: {
    ...message, role: message?.role === 1 ? "ROLE_USER" : message?.role,
  }} }, "1.0");
}
