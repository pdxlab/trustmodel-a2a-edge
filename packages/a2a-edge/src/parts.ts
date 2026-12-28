// Convenience constructors for A2A `Part` values.
//
// @a2a-js/sdk's `Part` is proto-generated — a discriminated union on
// `content.$case` plus required `metadata` / `filename` / `mediaType` fields.
// Customer code almost never needs that ceremony to send a text reply, so
// these helpers produce a spec-valid `Part` from the minimum input. They
// serialize over the wire the same as a plain `{ text }` object thanks to
// the A2A JSON binding, but they also typecheck under strict mode.

import type { Part } from "@a2a-js/sdk";

/** Build a text `Part`. The common case. */
export function textPart(text: string, metadata?: Record<string, unknown>): Part {
  return {
    content: { $case: "text", value: text },
    metadata,
    filename: "",
    mediaType: "text/plain",
  } as Part;
}

/** Build a JSON-data `Part` from an arbitrary serialisable value. */
export function dataPart(
  value: unknown,
  metadata?: Record<string, unknown>,
): Part {
  return {
    content: { $case: "data", value },
    metadata,
    filename: "",
    mediaType: "application/json",
  } as Part;
}

/**
 * Concatenate the text payload across every text `Part` in a message or
 * parts list, joined with newlines. Returns "" for messages with no text
 * parts.
 *
 * Accepts SDK in-memory parts as well as canonical wire JSON:
 * `{ content: { $case: "text", value } }` and the older/short shape
 * `{ text }`. Only the latter is the JSON wire shape. Users should NOT care about
 * which one the caller sent.
 */
export function readText(
  source: { parts: readonly Part[] } | readonly Part[],
): string {
  const parts = "parts" in source ? source.parts : source;
  const chunks: string[] = [];
  for (const part of parts) {
    const p = part as unknown as {
      content?: { $case: string; value?: unknown };
      text?: unknown;
    };
    if (p.content?.$case === "text" && typeof p.content.value === "string") {
      chunks.push(p.content.value);
    } else if (typeof p.text === "string") {
      chunks.push(p.text);
    }
  }
  return chunks.join("\n");
}
