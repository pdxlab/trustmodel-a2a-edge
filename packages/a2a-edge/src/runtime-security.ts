import { createHash, timingSafeEqual } from "node:crypto";
import { AgentCard } from "@a2a-js/sdk";
import { finalizeAgentCard } from "./agent-card.js";
import type { A2AEdgeConfig, TaskContext, TaskFailureDiagnostic } from "./types.js";

/** Fail closed for declared authentication the built-in runtime cannot enforce. */
export function validateSecurity(config: A2AEdgeConfig): void {
  const key = config.trustmodel?.apiKey;
  if (key !== undefined && (!key || /\s/.test(key))) {
    throw new Error("Inbound bearer key must be a non-empty token without whitespace");
  }
  for (const requirement of config.agentCard.securityRequirements ?? []) {
    for (const [name, scopes] of Object.entries(requirement.schemes)) {
      const scheme = config.agentCard.securitySchemes?.[name]?.scheme;
      if (!config.trustmodel?.apiKey || scheme?.$case !== "httpAuthSecurityScheme" ||
          scheme.value.scheme.toLowerCase() !== "bearer" || scopes.list.length) {
        throw new Error("Inbound security requires a configured bearer key and scopeless HTTP bearer requirements");
      }
    }
  }
}

export function authorized(header: string | null | undefined, config: A2AEdgeConfig): boolean {
  const expected = config.trustmodel?.apiKey;
  if (!expected) return true;
  const match = /^Bearer ([^\s]+)$/i.exec(header ?? "");
  if (!match) return false;
  const actual = Buffer.from(match[1]!, "utf8");
  const key = Buffer.from(expected, "utf8");
  return actual.length === key.length && timingSafeEqual(actual, key);
}

export function runtimeAgentCard(config: A2AEdgeConfig, endpoint: string): AgentCard {
  const card = finalizeAgentCard(config.agentCard, endpoint);
  if (config.trustmodel?.apiKey && !card.securityRequirements.length) {
    const security = AgentCard.fromJSON({
      securitySchemes: { trustmodelBearer: { httpAuthSecurityScheme: { scheme: "bearer" } } },
      securityRequirements: [{ schemes: { trustmodelBearer: {} } }],
    });
    card.securitySchemes = { ...card.securitySchemes, ...security.securitySchemes };
    card.securityRequirements = security.securityRequirements;
  }
  return card;
}

/** Safe diagnostic only: never copy error messages/stacks or caller content. */
export function reportTaskFailure(error: unknown, ctx: TaskContext, config: A2AEdgeConfig, executionId: string): void {
  const diagnostic: TaskFailureDiagnostic = {
    code: "AGENT_EXECUTION_FAILED",
    executionId,
    taskId: ctx.taskId,
    contextIdHash: createHash("sha256").update(ctx.contextId).digest("hex"),
    errorClass: error instanceof TypeError ? "TypeError" : error instanceof RangeError ? "RangeError" :
      error instanceof Error ? "Error" : "NonError",
  };
  if (config.onTaskError) {
    try { void Promise.resolve(config.onTaskError(diagnostic)).catch(() => console.error("A2A task failed", diagnostic)); return; } catch { /* Never fail the response via diagnostics. */ }
  }
  console.error("A2A task failed", diagnostic);
}
