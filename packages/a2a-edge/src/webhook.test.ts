import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { A2A_SIGNATURE_HEADER, A2A_TIMESTAMP_HEADER, signWebhookBody } from "./webhook.js";

describe("signWebhookBody", () => {
  const secret = "s3cret";
  const body = '{"eventId":"abc","eventType":"task.completed"}';
  const ts = "1734529200";

  it("returns a hex SHA-256 HMAC over timestamp.body", () => {
    const expected = createHmac("sha256", secret).update(`${ts}.${body}`, "utf8").digest("hex");
    expect(signWebhookBody(body, ts, secret)).toBe(expected);
  });

  it("changes when the body changes", () => {
    const a = signWebhookBody(body, ts, secret);
    const b = signWebhookBody(body + " ", ts, secret);
    expect(a).not.toBe(b);
  });

  it("changes when the timestamp changes (replay-window binding)", () => {
    const a = signWebhookBody(body, ts, secret);
    const b = signWebhookBody(body, String(Number(ts) + 1), secret);
    expect(a).not.toBe(b);
  });

  it("changes when the secret changes", () => {
    const a = signWebhookBody(body, ts, secret);
    const b = signWebhookBody(body, ts, secret + "!");
    expect(a).not.toBe(b);
  });
});

describe("header names", () => {
  it("are stable and lowercased for HTTP/2 compatibility", () => {
    expect(A2A_SIGNATURE_HEADER).toBe("x-trustmodel-a2a-signature");
    expect(A2A_TIMESTAMP_HEADER).toBe("x-trustmodel-a2a-timestamp");
  });
});

describe("connection id header", () => {
  it("is stable for the receiver's selector lookup", async () => {
    const { A2A_CONNECTION_ID_HEADER } = await import("./webhook.js");
    expect(A2A_CONNECTION_ID_HEADER).toBe("x-trustmodel-a2a-connection-id");
  });
});
