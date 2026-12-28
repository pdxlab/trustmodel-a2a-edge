import type { AgentCard, Message, Part } from "@a2a-js/sdk";

/**
 * User-supplied handler invoked for each inbound A2A task. Return the agent's
 * reply as an ordered list of {@link Part} values (text / data / file) and the
 * runtime wraps them into an A2A response message. Throw to surface a protocol
 * error to the caller.
 */
export type OnTaskHandler = (ctx: TaskContext) => Promise<TaskReply>;

export interface TaskContext {
  /** The caller's inbound message, parsed from the JSON-RPC envelope. */
  readonly message: Message;
  /** Internal per-execution telemetry UUID; never a caller-supplied or resumable protocol Task ID. */
  readonly taskId: string;
  /** Opaque conversation / correlation id (echoed from the request). */
  readonly contextId: string;
}

export interface TaskReply {
  parts: Part[];
  /**
   * Optional metadata surfaced in the response message. The runtime also
   * forwards this to the TrustModel webhook event.
   */
  metadata?: Record<string, unknown>;
}

/**
 * Edge function configuration. Pass to {@link createA2AHandler}.
 */
export interface A2AEdgeConfig {
  /**
   * Agent card served at `/.well-known/agent-card.json` (and the legacy
   * `/agent.json`). Must follow the A2A v1.0 spec; the runtime fills in
   * `protocolVersion`, `supportedInterfaces`, and `preferredTransport`
   * defaults when they are omitted.
   */
  agentCard: Partial<AgentCard> & Pick<AgentCard, "name" | "description" | "version">;
  /** Executed on every inbound A2A task. See {@link OnTaskHandler}. */
  onTask: OnTaskHandler;
  /** TrustModel wiring. Omit to run the edge function without pushing events. */
  trustmodel?: TrustModelConfig;
  /** Safe error diagnostics; defaults to console.error. No raw error text or stack is supplied. */
  onTaskError?: (diagnostic: TaskFailureDiagnostic) => void;
}

export interface TrustModelConfig {
  /** Full URL of the TrustModel webhook endpoint (e.g. `https://app.trustmodel.ai/v1/a2a/events/`). */
  webhookUrl: string;
  /**
   * A2AConnection UUID assigned by the TrustModel console at connection time.
   * Sent as the `X-TrustModel-A2A-Connection-Id` header so the receiver can
   * O(1) select which webhook_secret to verify against. Not a secret — HMAC
   * authenticates the body.
   */
  connectionId: string;
  /**
   * Shared secret used to HMAC-sign outbound events. The TrustModel console
   * generates this at connection time; store it in your edge runtime's secret
   * manager and read it from an env var.
   */
  webhookSecret: string;
  /**
   * Bearer sent on outbound A2A task calls FROM TrustModel TO this edge
   * function. Optional — omit for agents that accept unauthenticated A2A.
   * NOT used for outbound webhook pushes; the webhook is authenticated by
   * HMAC + connection id.
   */
  apiKey?: string;
  /** Hostname + port the edge function serves from (e.g. `https://agent.acme.com`).
   * Used to populate the `source.url` field in webhook events. Optional — defaults
   * to the request's `Host` header at runtime. */
  publicUrl?: string;
  /**
   * HTTP request timeout for webhook pushes, in milliseconds. Defaults to 5000.
   * Keep this short — the webhook is fire-and-forget and must not block the
   * A2A response to the caller.
   */
  webhookTimeoutMs?: number;
}

/** Shape of the outbound webhook event posted to TrustModel. */
export interface A2AWebhookEvent {
  eventId: string;
  eventType: "task.completed" | "task.failed";
  timestamp: string;
  taskId: string;
  contextId: string;
  agentName: string;
  source?: { url?: string };
  metrics: {
    latencyMs: number;
    inputTokenCount?: number;
    outputTokenCount?: number;
    toolCallCount?: number;
  };
  /**
   * Only hashed identifiers are transmitted — never the raw input/output text.
   * `inputHash` and `outputHash` are hex-encoded SHA-256 digests of the UTF-8
   * encoded part text, concatenated in order with `` (record separator).
   */
  inputHash?: string;
  outputHash?: string;
  metadata?: Record<string, unknown>;
  error?: { message: string };
}

/** Non-content diagnostic suitable for server-side logs/metrics. */
export interface TaskFailureDiagnostic {
  code: "AGENT_EXECUTION_FAILED";
  /** Public error correlation UUID, separate from internal task identity. */
  executionId: string;
  taskId: string;
  contextIdHash: string;
  errorClass: "TypeError" | "RangeError" | "Error" | "NonError";
}
