import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { pushWebhookEvent } from "./webhook.js";
import { AgentCard } from "@a2a-js/sdk";
import { createA2AFetchHandler } from "./fetch-handler.js";
import { createA2AHandler } from "./handler.js";
import { textPart } from "./parts.js";
import { runtimeAgentCard } from "./runtime-security.js";
import type { A2AEdgeConfig, TaskReply } from "./types.js";

vi.mock("./webhook.js", async importOriginal => ({
  ...await importOriginal<object>(), pushWebhookEvent: vi.fn(async () => {}),
}));

const card = { name: "synthetic", description: "Auth fixture", version: "test" };
const envelope = () => ({ jsonrpc: "2.0", id: "synthetic", method: "SendMessage", params: {
  message: { messageId: "synthetic", role: "ROLE_USER", parts: [{ text: "synthetic" }] },
} });

describe.each(["Fetch", "Express"])("%s inbound controls (TRUS-2814)", transport => {
  async function withHandler(config: A2AEdgeConfig, test: (send: (body: unknown, headers?: Record<string,string>, path?: string) => Promise<Response>) => Promise<void>) {
    if (transport === "Fetch") {
      const handle = createA2AFetchHandler(config);
      await test((body, headers = {}, path = "/a2a/v1") => handle(new Request(`https://synthetic.example${path}`, {
        method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
      })));
    } else {
      const server = createA2AHandler(config).listen(0, "127.0.0.1");
      await new Promise<void>(resolve => server.once("listening", resolve));
      try {
        const base = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
        await test((body, headers = {}, path = "/a2a/v1") => fetch(`${base}${path}`, {
          method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
        }));
      } finally { await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())); }
    }
  }

  it("enforces the configured inbound key on both original and native paths", async () => {
    const onTask = vi.fn(async () => ({parts:[textPart("synthetic reply")]}));
    await withHandler({agentCard:card,onTask,trustmodel:{apiKey:"synthetic-inbound-key",webhookUrl:"https://synthetic.invalid/events",webhookSecret:"synthetic",connectionId:"synthetic"}}, async send => {
      for (const path of ["/a2a", "/a2a/v1"]) {
        for (const authorization of [undefined, "Bearer wrong-key", "Basic synthetic"]) {
          const before = onTask.mock.calls.length;
          const response = await send(envelope(), {"A2A-Version":"1.0", ...(authorization ? {Authorization:authorization}: {})}, path);
          expect(response.status).toBe(401);
          expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
          expect(onTask.mock.calls.length).toBe(before);
        }
        const response = await send(envelope(), {"A2A-Version":"1.0",Authorization:"Bearer synthetic-inbound-key"}, path);
        expect(response.status).toBe(200);
        expect((await response.json()).result.message.role).toBe("ROLE_AGENT");
      }
      expect(onTask).toHaveBeenCalledTimes(2);
    });
  });

  it("rejects task references on strict, explicit legacy and both headerless shims", async () => {
    const onTask = vi.fn(async () => ({parts:[]}));
    await withHandler({agentCard:card,onTask}, async send => {
      for (const scenario of [
        {version:"1.0",path:"/a2a/v1",method:"SendMessage",role:"ROLE_USER"},
        {version:undefined,path:"/a2a",method:"SendMessage",role:"ROLE_USER"},
        {version:undefined,path:"/a2a",method:"message/send",role:1},
        {version:"0.3",path:"/a2a",method:"message/send",role:"user"},
      ]) {
        for (const reference of [{taskId:"unknown"}, {referenceTaskIds:["unknown"]}]) {
          const body = envelope();
          Object.assign(body, {method:scenario.method});
          Object.assign(body.params.message,{role:scenario.role,...reference,...(scenario.version==="0.3"?{kind:"message",parts:[{kind:"text",text:"synthetic"}]}:{})});
          const response = await send(body, scenario.version ? {"A2A-Version":scenario.version}:{}, scenario.path);
          expect((await response.json()).error.code).toBe(-32001);
        }
      }
      expect(onTask).not.toHaveBeenCalled();
    });
  });

  it("headerless SendMessage rejects agent and malformed roles before execution", async () => {
    const onTask=vi.fn(async()=>({parts:[]}));
    await withHandler({agentCard:card,onTask},async send=>{
      for (const role of ["ROLE_AGENT",2,null,undefined,"invalid"]) {
        const body=envelope(); Object.assign(body.params.message,{role});
        expect((await (await send(body,{},"/a2a")).json()).error.code).toBe(-32602);
      }
      expect(onTask).not.toHaveBeenCalled();
    });
  });

  it("strict native requests reject pre-release numeric roles before execution", async () => {
    const onTask = vi.fn(async () => ({parts:[]}));
    await withHandler({agentCard:card,onTask}, async send => {
      const body=envelope(); Object.assign(body.params.message,{role:1});
      expect((await (await send(body,{"A2A-Version":"1.0"})).json()).error.code).toBe(-32602);
      expect(onTask).not.toHaveBeenCalled();
    });
  });

  it("emits safe failure diagnostics without TrustModel wiring and without raw error/context", async () => {
    const log = vi.spyOn(console,"error").mockImplementation(() => {});
    try {
      const onTask=vi.fn(async () => {throw new TypeError("synthetic-error-secret");});
      await withHandler({agentCard:card,onTask}, async send => {
        const body=envelope(); Object.assign(body.params.message,{contextId:"synthetic-context-secret"});
        const response=await (await send(body,{"A2A-Version":"1.0"})).json();
        expect(response.error.message).toBe("Agent execution failed");
        expect(response.error.data.executionId).toMatch(/^[a-f0-9-]{36}$/);
        const diagnostic=log.mock.calls[0]![1] as {executionId:string;taskId:string};
        expect(diagnostic.executionId).toBe(response.error.data.executionId);
        expect(diagnostic.taskId).not.toBe(response.error.data.executionId);
        expect(response.error.data.taskId).toBeUndefined();
        expect(diagnostic).not.toHaveProperty("contextIdHash");
        expect(log).toHaveBeenCalledWith("A2A task failed",expect.objectContaining({code:"AGENT_EXECUTION_FAILED",errorClass:"TypeError",executionId:expect.stringMatching(/^[a-f0-9-]{36}$/)}));
        expect(JSON.stringify(log.mock.calls)).not.toContain("synthetic-error-secret");
        expect(JSON.stringify(log.mock.calls)).not.toContain("synthetic-context-secret");
      });
    } finally {log.mockRestore();}
  });

  it("routes safe diagnostics to the configured callback", async () => {
    const onTaskError=vi.fn();
    await withHandler({agentCard:card,onTask:async()=>{throw new Error("synthetic-private-error");},onTaskError}, async send => {
      await send(envelope(),{"A2A-Version":"1.0"});
      expect(onTaskError).toHaveBeenCalledWith(expect.objectContaining({code:"AGENT_EXECUTION_FAILED",errorClass:"Error"}));
      expect(JSON.stringify(onTaskError.mock.calls)).not.toContain("synthetic-private-error");
    });
  });

  it.each(["sdk", "plain"])("uses the documented separator for %s reply webhook interoperability", async shape => {
    vi.mocked(pushWebhookEvent).mockClear();
    await withHandler({agentCard:card,onTask:async()=>({parts:(shape === "sdk" ? [textPart("synthetic-one"),textPart("synthetic-two")] : [{text:"synthetic-one"},{text:"synthetic-two"}]) as TaskReply["parts"]}),trustmodel:{webhookUrl:"https://synthetic.invalid",webhookSecret:"synthetic",connectionId:"synthetic"}},async send=>{
      const body=envelope(); body.params.message.parts=[{text:"synthetic-one"},{text:"synthetic-two"}];
      await send(body,{"A2A-Version":"1.0"});
      const event=vi.mocked(pushWebhookEvent).mock.calls[0]![0];
      const expected=createHash("sha256").update("synthetic-one\u001esynthetic-two").digest("hex");
      expect(event.inputHash).toBe(expected);
      expect(event.outputHash).toBe(expected);
    });
  });

  it("fails closed when card requirements have no enforceable inbound authentication", () => {
    const source=AgentCard.fromJSON({...card,securitySchemes:{oauth:{oauth2SecurityScheme:{oauth2MetadataUrl:"https://synthetic.example/oauth"}}},securityRequirements:[{schemes:{oauth:{list:["synthetic-scope"]}}}]});
    const config={agentCard:source,onTask:async()=>({parts:[]})};
    expect(()=>transport==="Fetch"?createA2AFetchHandler(config):createA2AHandler(config)).toThrow("Inbound security requires");
  });
});

it("a configured key advertises enforced bearer authentication without disclosing the key", () => {
  const config={agentCard:card,onTask:async()=>({parts:[]}),trustmodel:{apiKey:"synthetic-secret-key",webhookUrl:"https://synthetic.invalid",webhookSecret:"synthetic",connectionId:"synthetic"}};
  const wire=AgentCard.toJSON(runtimeAgentCard(config,"https://synthetic.example/a2a/v1"));
  expect(wire).toMatchObject({securityRequirements:[{schemes:{trustmodelBearer:{}}}],securitySchemes:{trustmodelBearer:{httpAuthSecurityScheme:{scheme:"bearer"}}}});
  expect(JSON.stringify(wire)).not.toContain("synthetic-secret-key");
});

it("Express authenticates malformed and oversized bodies before parsing", async () => {
  const onTask=vi.fn(async()=>({parts:[]}));
  const server=createA2AHandler({agentCard:card,onTask,trustmodel:{apiKey:"synthetic",webhookUrl:"https://synthetic.invalid",webhookSecret:"synthetic",connectionId:"synthetic"}}).listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  try {
    for (const body of ["{", "x".repeat(1024*1024+1)]) {
      const response=await fetch(`http://127.0.0.1:${(server.address() as {port:number}).port}/a2a/v1`,{method:"POST",headers:{"Content-Type":"application/json"},body});
      expect(response.status).toBe(401);
    }
    expect(onTask).not.toHaveBeenCalled();
  } finally {await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
