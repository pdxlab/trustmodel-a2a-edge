import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { AgentCard, Message, SendMessageResponse } from "@a2a-js/sdk";
import { ClientFactory, JsonRpcTransportFactory } from "@a2a-js/sdk/client";
import { createA2AFetchHandler } from "./fetch-handler.js";
import { createA2AHandler } from "./handler.js";
import { textPart, dataPart, readText } from "./parts.js";
import { finalizeAgentCard } from "./agent-card.js";
import { encodeCard } from "./wire.js";

const config = { agentCard: { name: "synthetic", description: "Conformance fixture", version: "test" },
  onTask: vi.fn(async () => ({ parts: [textPart("synthetic reply"), dataPart({ ok: true })] })) };
const envelope = (version = "1.0") => ({ jsonrpc: "2.0", id: "test", method: version === "1.0" ? "SendMessage" : "message/send",
  params: { message: { messageId: "request", role: version === "1.0" ? "ROLE_USER" : "user",
    ...(version === "0.3" ? { kind: "message" } : {}),
    parts: [{ text: "synthetic input", ...(version === "0.3" ? { kind: "text" } : {}) }] } } });

describe.each(["Fetch", "Express"])("%s pinned A2A wire contract (TRUS-2838)", transport => {
  let server: Server | undefined;
  let base = "https://example.test";
  let fetchImpl: typeof fetch;
  beforeAll(async () => {
    if (transport === "Express") {
      server = createA2AHandler(config).listen(0, "127.0.0.1");
      await new Promise<void>(resolve => server!.once("listening", resolve));
      base = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
      fetchImpl = fetch;
    } else {
      const handler = createA2AFetchHandler(config);
      fetchImpl = async (input, init) => handler(new Request(input, init));
    }
  });
  afterAll(async () => { if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve())); });
  const request = async (body: unknown, version: string | null = "1.0", path = "/a2a/v1") => {
    const response = await fetchImpl(`${base}${path}`, { method: "POST", headers: {
      "Content-Type": "application/json", ...(version === null ? {} : { "A2A-Version": version }),
    }, body: typeof body === "string" ? body : JSON.stringify(body) });
    return response.json();
  };
  it("C03–05 serializes typed Parts and response envelope using canonical SDK wire JSON", async () => {
    const reply = await request(envelope());
    expect(reply.result.message.role).toBe("ROLE_AGENT");
    expect(reply.result.message.parts).toEqual([
      { text: "synthetic reply", mediaType: "text/plain" }, { data: { ok: true }, mediaType: "application/json" },
    ]);
    expect(reply.result.message.taskId).toBeUndefined();
    expect(SendMessageResponse.fromJSON(reply.result).payload?.$case).toBe("message");
  });
  it("C01 rejects unsupported versions before execution", async () => {
    const before = config.onTask.mock.calls.length;
    expect((await request(envelope(), "99.0")).error.code).toBe(-32009);
    expect(config.onTask.mock.calls.length).toBe(before);
  });
  it("C13 uses actual legacy message/role/part shapes when the header is missing", async () => {
    const reply = await request(envelope("0.3"), null, "/a2a");
    expect(reply.result).toMatchObject({ kind: "message", role: "agent" });
    expect(reply.result.parts[0]).toMatchObject({ kind: "text", text: "synthetic reply" });
    expect((await request(envelope(), null)).error.code).toBe(-32009);
  });
  it("preserves headerless hybrid clients only on the original endpoint", async () => {
    const reply = await request(envelope(), null, "/a2a");
    expect(reply.result.role).toBe(2);
    expect(reply.result.taskId).toBeUndefined();
    expect(reply.result.parts[0].text).toBe("synthetic reply");
    expect(reply.result.message).toBeUndefined();
  });
  it("retains null IDs and headerless shim missing IDs without accepting native notifications", async () => {
    const body = envelope() as {id?: string | null} & Omit<ReturnType<typeof envelope>, "id">;
    body.id = null;
    expect((await request(body)).id).toBeNull();
    delete body.id;
    expect((await request(body, null, "/a2a")).id).toBeNull();
    expect((await request(body)).error.code).toBe(-32600);
  });
  it("C09 handles malformed JSON and invalid envelopes", async () => {
    expect((await request("{")).error.code).toBe(-32700);
    expect((await request({ ...envelope(), jsonrpc: "1.0" })).error.code).toBe(-32600);
    expect((await request({ ...envelope(), method: null })).error.code).toBe(-32600);
    expect((await request({ ...envelope(), params: {} })).error.code).toBe(-32602);
  });
  it("C07 rejects phantom task references", async () => {
    const body = envelope();
    Object.assign(body.params.message, { taskId: "unknown" });
    expect((await request(body)).error.code).toBe(-32001);
  });
  it("C02 emits version-specific Agent Cards", async () => {
    const currentResponse = await fetchImpl(`${base}/.well-known/agent-card.json`, {headers: {"A2A-Version":"1.0"}});
    expect(currentResponse.headers.get("Vary")).toContain("A2A-Version");
    const current = await currentResponse.json();
    expect(AgentCard.fromJSON(current).supportedInterfaces[0]?.protocolVersion).toBe("1.0");
    expect(current.url).toBeUndefined();
    const legacyResponse = await fetchImpl(`${base}/.well-known/agent-card.json`);
    expect(legacyResponse.headers.get("Vary")).toContain("A2A-Version");
    const legacy = await legacyResponse.json();
    expect(legacy.protocolVersion).toBe("0.3");
    expect(legacy.url).toContain("/a2a");
  });
  it("official SDK client can send and decode our synchronous response", async () => {
    const wireCard = await (await fetchImpl(`${base}/.well-known/agent-card.json`, {headers:{"A2A-Version":"1.0"}})).json();
    const client = await new ClientFactory({ transports: [new JsonRpcTransportFactory({ fetchImpl })] })
      .createFromAgentCard(AgentCard.fromJSON(wireCard));
    const reply = await client.sendMessage({ message: Message.fromJSON(envelope().params.message) });
    expect(reply).toBeDefined();
    expect(JSON.stringify(reply)).toContain("synthetic reply");
  });
});

it("readText handles readonly part arrays and messages", () => {
  const parts = [textPart("synthetic")] as const;
  expect(readText(parts)).toBe("synthetic");
  expect(readText({ parts })).toBe("synthetic");
});

it("discovery retains SDK-native auth requirements and cannot advertise unimplemented streaming", () => {
  const source = AgentCard.fromJSON({ name: "synthetic", description: "test", version: "test",
    capabilities: { streaming: true },
    securitySchemes: { bearer: { httpAuthSecurityScheme: { scheme: "bearer" } } },
    securityRequirements: [{ schemes: { bearer: { list: [] } } }] });
  const card = finalizeAgentCard(source, "https://example.test/a2a");
  const native = encodeCard(card, "1.0");
  expect(native.securityRequirements).toEqual([{ schemes: { bearer: {} } }]);
  expect(card.capabilities?.streaming).toBe(false);
  const legacy = encodeCard(card, "0.3");
  expect(legacy.security).toEqual([{ bearer: [] }]);
  expect(legacy.securitySchemes).toEqual({ bearer: { type: "http", scheme: "bearer" } });
});
