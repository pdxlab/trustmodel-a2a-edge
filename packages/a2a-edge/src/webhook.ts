import { createHmac, randomUUID } from "node:crypto";
import type { A2AWebhookEvent, TrustModelConfig } from "./types.js";

/** Header the TrustModel receiver reads for HMAC verification. */
export const A2A_SIGNATURE_HEADER = "x-trustmodel-a2a-signature";
/** Header the TrustModel receiver reads for replay-window enforcement. */
export const A2A_TIMESTAMP_HEADER = "x-trustmodel-a2a-timestamp";
/**
 * Header the TrustModel receiver reads to select which A2AConnection to verify
 * against. Carries the connection UUID assigned by the TrustModel console.
 * Not a secret — HMAC authenticates the body — but a stable selector.
 */
export const A2A_CONNECTION_ID_HEADER = "x-trustmodel-a2a-connection-id";

/**
 * Computes the canonical HMAC-SHA256 signature over `timestamp + "." + body`.
 *
 * The timestamp binding prevents a captured payload from being replayed outside
 * the receiver's acceptance window. Mirrors the pattern in
 * `aurora-gateway/shadow_discovery/webhook_dispatch.py` so one wire contract
 * covers both directions.
 */
export function signWebhookBody(body: string, timestamp: string, secret: string): string {
  const mac = createHmac("sha256", secret);
  mac.update(`${timestamp}.${body}`, "utf8");
  return mac.digest("hex");
}

/**
 * Posts an {@link A2AWebhookEvent} to TrustModel with HMAC-SHA256 + bearer
 * auth. Fire-and-forget: errors are logged to stderr and swallowed so the
 * A2A response path is never blocked by TrustModel availability.
 */
export async function pushWebhookEvent(
  event: A2AWebhookEvent,
  tm: TrustModelConfig,
): Promise<void> {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signWebhookBody(body, timestamp, tm.webhookSecret);

  const controller = new AbortController();
  const timeoutMs = tm.webhookTimeoutMs ?? 5000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(tm.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [A2A_CONNECTION_ID_HEADER]: tm.connectionId,
        [A2A_SIGNATURE_HEADER]: signature,
        [A2A_TIMESTAMP_HEADER]: timestamp,
      },
      body,
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error(
        `[trustmodel/a2a-edge] webhook push failed: ${res.status} ${res.statusText}`,
      );
    }
  } catch (err) {
    console.error("[trustmodel/a2a-edge] webhook push error:", err);
  } finally {
    clearTimeout(timer);
  }
}

/** Convenience factory to stamp a fresh event id + timestamp. */
export function newEventId(): string {
  return randomUUID();
}

export function nowIsoTimestamp(): string {
  return new Date().toISOString();
}
