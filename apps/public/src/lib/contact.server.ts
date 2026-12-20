import { z } from "zod";
import { contactEmail } from "./contact-email.server";
import { contactErrors, contactSchema } from "@bpf/shared/contact";
import { readBinding, readSecret } from "@bpf/shared/env.server";
import { contactConfig, site } from "@bpf/shared/site";

type ContactEmailBinding = {
  send(message: {
    from: string;
    to: string[];
    replyTo: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<unknown>;
};
type ContactRateLimit = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

const MAX_BODY_BYTES = 32768;
const unavailable = "Message sending is unavailable. Please email us directly.";
const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export async function handleContact(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405, { Allow: "POST" });
  }
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return json({ error: "Cross-site request rejected." }, 403);
  }
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json"
  ) {
    return json({ error: "Send your message as JSON." }, 415);
  }
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return json({ error: "Your message is too large." }, 413);
  }

  const binding = readBinding<ContactEmailBinding>("CONTACT_EMAIL");
  const limiter = readBinding<ContactRateLimit>("CONTACT_RATE_LIMITER");
  const recipients = z
    .array(z.email())
    .min(1)
    .max(10)
    .safeParse(
      (readSecret("CONTACT_EMAIL_TO") ?? site.email).split(",").map((email) => email.trim()),
    );
  if (!binding || !limiter || !recipients.success) {
    console.error(JSON.stringify({ msg: "contact email configuration unavailable" }));
    return json({ error: unavailable }, 503);
  }

  try {
    // Cloudflare supplies this header. Missing IPs share one bucket, never an unlimited bypass.
    const key = `${new URL(request.url).host}:contact:${request.headers.get("cf-connecting-ip") ?? "unknown"}`;
    if (!(await limiter.limit({ key })).success) {
      return json({ error: "Too many messages. Please wait a minute and try again." }, 429, {
        "Retry-After": "60",
      });
    }
  } catch {
    console.error(JSON.stringify({ msg: "contact rate limiter failed" }));
    return json({ error: unavailable }, 503);
  }

  let payload: unknown;
  try {
    const body = await readBody(request);
    if (body === null) return json({ error: "Your message is too large." }, 413);
    payload = JSON.parse(body);
  } catch {
    return json(
      { error: "Your message could not be read. Please check the form and try again." },
      400,
    );
  }
  const parsed = contactSchema.safeParse(payload);
  if (!parsed.success) {
    return json(
      { error: "Please check the form fields.", fields: contactErrors(parsed.error) },
      400,
    );
  }

  try {
    await binding.send({
      from: contactConfig.from,
      to: recipients.data,
      replyTo: parsed.data.email,
      ...contactEmail(parsed.data, new URL(request.url).origin),
    });
    return json({ success: true }, 200);
  } catch {
    // Provider errors can contain submitted addresses or message content.
    console.error(JSON.stringify({ msg: "contact email send failed" }));
    return json(
      {
        error: "We couldn't confirm your message was sent. Please try again or email us directly.",
      },
      502,
    );
  }
}
