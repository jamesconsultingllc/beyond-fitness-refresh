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
const TURNSTILE_ACTION = "contact";
const unavailable = "Message sending is unavailable. Please email us directly.";
const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

const siteverifyResult = z.object({
  success: z.boolean(),
  action: z.string().optional(),
  hostname: z.string().optional(),
  "error-codes": z.array(z.string()).optional(),
});

/** Redeems the single-use Turnstile token; only this form's action on this host passes. */
async function verifyTurnstile(
  request: Request,
  secret: string,
): Promise<"passed" | "rejected" | "unavailable"> {
  const token = request.headers.get("cf-turnstile-response") ?? "";
  if (!token || token.length > 2048) return "rejected";
  const form = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) form.set("remoteip", ip);
  let result: z.infer<typeof siteverifyResult>;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`siteverify ${response.status}`);
    result = siteverifyResult.parse(await response.json());
  } catch {
    console.error(JSON.stringify({ msg: "contact turnstile unavailable" }));
    return "unavailable";
  }
  if (
    result.success &&
    result.action === TURNSTILE_ACTION &&
    result.hostname === new URL(request.url).hostname
  ) {
    return "passed";
  }
  console.error(
    JSON.stringify({ msg: "contact turnstile rejected", codes: result["error-codes"] ?? [] }),
  );
  return "rejected";
}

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
  const turnstileSecret = readSecret("TURNSTILE_SECRET");
  const recipients = z
    .array(z.email())
    .min(1)
    .max(10)
    .safeParse(
      (readSecret("CONTACT_EMAIL_TO") ?? site.email).split(",").map((email) => email.trim()),
    );
  if (!binding || !limiter || !turnstileSecret || !recipients.success) {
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

  const verification = await verifyTurnstile(request, turnstileSecret);
  if (verification === "unavailable") return json({ error: unavailable }, 503);
  if (verification === "rejected") {
    return json({ error: "We couldn't verify this message. Please try again." }, 403);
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
