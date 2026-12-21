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
 * Wraps the two legal wire shapes: the current A2A v1.0 proto-style
 * `{ content: { $case: "text", value } }` and the older/short shape
 * `{ text }` that some clients still emit. Users should NOT care about
 * which one the caller sent.
 */
export function readText(
  source: { parts: readonly Part[] } | readonly Part[],
): string {
  const parts = Array.isArray(source) ? source : source.parts;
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
