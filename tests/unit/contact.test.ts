// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleContact } from "../../apps/public/src/lib/contact.server";
import { existsSync } from "node:fs";
import { contactEmail as buildEmail } from "../../apps/public/src/lib/contact-email.server";
import { contactConfig, site } from "@bpf/shared/site";

const contactEmail = (submission: typeof data) => buildEmail(submission, "https://example.com");
const data = {
  name: "Website Visitor",
  email: "visitor@example.com",
  phone: "",
  message: "I would like to discuss training.",
};
const send = vi.fn(async (_message: unknown) => {});
const limit = vi.fn(async (_options: { key: string }) => ({ success: true }));
const siteverify = vi.fn(async (_url: string, _init: RequestInit) =>
  Response.json({ success: true, action: "contact", hostname: "example.com" }),
);
const env = {
  CONTACT_EMAIL: { send },
  CONTACT_RATE_LIMITER: { limit },
  TURNSTILE_SECRET: "secret",
};
const request = (body: unknown = data, headers: Record<string, string> = {}) =>
  new Request("https://example.com/api/contact", {
    method: "POST",
    headers: {
      origin: "https://example.com",
      "content-type": "application/json",
      "cf-turnstile-response": "token",
      ...headers,
    },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.stubGlobal("__env__", env);
  vi.stubGlobal("fetch", siteverify);
  vi.stubEnv("CONTACT_EMAIL_TO", "");
  send.mockReset().mockResolvedValue(undefined);
  limit.mockReset().mockResolvedValue({ success: true });
  siteverify
    .mockReset()
    .mockResolvedValue(
      Response.json({ success: true, action: "contact", hostname: "example.com" }),
    );
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Contact email endpoint", () => {
  it("awaits Cloudflare acceptance and sends HTML and text to the configured destination only", async () => {
    let accept!: () => void;
    send.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          accept = resolve;
        }),
    );
    let finished = false;
    const result = handleContact(request()).then((response) => {
      finished = true;
      return response;
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(finished).toBe(false);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: contactConfig.from,
        to: [site.email],
        replyTo: data.email,
        html: expect.stringContaining("<h1"),
        text: expect.stringContaining(data.message),
      }),
    );
    accept();
    const response = await result;
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("supports server-only multiple verified destinations", async () => {
    vi.stubGlobal("__env__", {
      ...env,
      CONTACT_EMAIL_TO: " owner@example.com, trainer@example.com ",
    });
    expect((await handleContact(request())).status).toBe(200);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["owner@example.com", "trainer@example.com"],
      }),
    );
  });

  it.each([
    { ...data, name: "   " },
    { ...data, email: "not-an-email" },
    { ...data, email: "a@example.com\r\nBcc: spam@example.com" },
    { ...data, name: "name\ninjected header" },
    { ...data, phone: "x".repeat(51) },
    { ...data, message: " " },
    { ...data, message: "x".repeat(5001) },
    { ...data, to: "other@example.com" },
    { ...data, from: "other@example.com" },
  ])("rejects invalid or caller-controlled routing fields: %j", async (body) => {
    expect((await handleContact(request(body))).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests, unsupported bodies and non-POST methods", async () => {
    expect((await handleContact(request(data, { origin: "https://other.example" }))).status).toBe(
      403,
    );
    expect((await handleContact(request(data, { origin: "" }))).status).toBe(403);
    expect((await handleContact(request(data, { "content-type": "text/plain" }))).status).toBe(415);
    expect((await handleContact(new Request("https://example.com/api/contact"))).status).toBe(405);
    expect(send).not.toHaveBeenCalled();
  });

  it("bounds actual body bytes even without Content-Length and rejects malformed JSON", async () => {
    expect((await handleContact(request({ ...data, message: "x".repeat(33000) }))).status).toBe(
      413,
    );
    const malformed = new Request("https://example.com/api/contact", {
      method: "POST",
      headers: { origin: "https://example.com", "content-type": "application/json" },
      body: "{",
    });
    expect((await handleContact(malformed)).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("fails closed on missing bindings, Turnstile secret or malformed recipient configuration", async () => {
    for (const config of [
      { CONTACT_RATE_LIMITER: { limit }, TURNSTILE_SECRET: "secret" },
      { CONTACT_EMAIL: { send }, TURNSTILE_SECRET: "secret" },
      { CONTACT_EMAIL: { send }, CONTACT_RATE_LIMITER: { limit } },
      { ...env, CONTACT_EMAIL_TO: "invalid" },
    ]) {
      vi.stubGlobal("__env__", config);
      expect((await handleContact(request())).status).toBe(503);
    }
    expect(siteverify).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("redeems the Turnstile token with the secret and visitor IP before sending", async () => {
    expect((await handleContact(request(data, { "cf-connecting-ip": "192.0.2.1" }))).status).toBe(
      200,
    );
    const [url, init] = siteverify.mock.calls[0]!;
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      secret: "secret",
      response: "token",
      remoteip: "192.0.2.1",
    });
    expect(send).toHaveBeenCalledOnce();
  });

  it.each([
    ["no token", { "cf-turnstile-response": "" }, undefined],
    ["an oversized token", { "cf-turnstile-response": "x".repeat(2049) }, undefined],
    ["a failed check", {}, { success: false, "error-codes": ["timeout-or-duplicate"] }],
    ["another form's action", {}, { success: true, action: "signup", hostname: "example.com" }],
    ["another host", {}, { success: true, action: "contact", hostname: "evil.example" }],
  ])("rejects %s without sending", async (_case, headers, result) => {
    if (result) siteverify.mockResolvedValue(Response.json(result));
    const response = await handleContact(request(data, headers));
    expect(response.status).toBe(403);
    expect(siteverify).toHaveBeenCalledTimes(result ? 1 : 0);
    expect(send).not.toHaveBeenCalled();
  });

  it("logs Turnstile error codes without submitted data", async () => {
    siteverify.mockResolvedValue(
      Response.json({ success: false, "error-codes": ["invalid-input-secret"] }),
    );
    expect((await handleContact(request())).status).toBe(403);
    expect(console.error).toHaveBeenCalledWith(
      JSON.stringify({ msg: "contact turnstile rejected", codes: ["invalid-input-secret"] }),
    );
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(data.email);
  });

  it.each([
    ["is unreachable", () => siteverify.mockRejectedValue(new Error("offline"))],
    ["errors", () => siteverify.mockResolvedValue(new Response("busy", { status: 500 }))],
    ["returns an unexpected body", () => siteverify.mockResolvedValue(Response.json({}))],
  ])("fails closed when siteverify %s", async (_case, arrange) => {
    arrange();
    expect((await handleContact(request())).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });

  it("returns retry guidance without sending when rate-limited", async () => {
    limit.mockResolvedValue({ success: false });
    const response = await handleContact(request(data, { "cf-connecting-ip": "192.0.2.1" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(limit).toHaveBeenCalledWith({ key: "example.com:contact:192.0.2.1" });
    expect(send).not.toHaveBeenCalled();
  });

  it("does not bypass failed abuse protection", async () => {
    limit.mockRejectedValue(new Error("Unavailable"));
    expect((await handleContact(request())).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });

  it("reports provider failure without exposing submitted data in responses or logs", async () => {
    send.mockRejectedValue(new Error(`Unverified ${data.email}: ${data.message}`));
    const response = await handleContact(request());
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain(data.email);
    expect(console.error).toHaveBeenCalledWith(
      JSON.stringify({ msg: "contact email send failed" }),
    );
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(data.email);
  });
});

describe("Branded contact email", () => {
  it("escapes all submitted markup and preserves message line breaks in both alternatives", () => {
    const email = contactEmail({
      ...data,
      name: `<img src=x onerror="alert('x')"> & Friend`,
      phone: "<script>unsafe</script>",
      message: "<a>Message</a>\r\nSecond line & more",
    });
    expect(email.html).toContain(
      "&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt; &amp; Friend",
    );
    expect(email.html).toContain("&lt;script&gt;unsafe&lt;/script&gt;");
    expect(email.html).toContain("&lt;a&gt;Message&lt;/a&gt;<br>Second line &amp; more");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html.match(/<img/g)).toHaveLength(5);
    expect(email.html).not.toContain("<script>");
    expect(email.text).toContain("<a>Message</a>\r\nSecond line & more");
    expect(email.html).toContain(`href="mailto:visitor%40example.com"`);
    expect(email.html).toContain('role="presentation"');
  });

  it("omits an empty optional phone field in both alternatives", () => {
    const email = contactEmail(data);
    expect(email.text).not.toContain("Phone:");
    expect(email.html).not.toContain(">Phone</span>");
    expect(email.html).not.toContain("tel:");
    expect(email.text).toContain(`Reply to: ${data.email}`);
  });

  it.each([
    ["(214) 555-0142", "tel:2145550142"],
    ["+1 214.555.0142", "tel:+12145550142"],
  ])("links the dialable phone number %s", (phone, href) => {
    const { html } = contactEmail({ ...data, phone });
    expect(html).toContain(">Phone</span>");
    expect(html).toContain(`href="${href}"`);
  });

  it.each(["evenings only", "214-555-0142 ext 5", "123"])(
    "shows the phone value %s without a call link",
    (phone) => {
      const { html } = contactEmail({ ...data, phone });
      expect(html).toContain(phone);
      expect(html).not.toContain("tel:");
    },
  );

  const reply = (message: string, name = data.name) => {
    const { html } = contactEmail({ ...data, name, message });
    const href = html.match(/href="(mailto:[^"]*\?[^"]*)"/)![1]!.replaceAll("&amp;", "&");
    return { href, url: new URL(href) };
  };

  it("opens a pre-filled reply to the visitor with their message quoted", () => {
    const { url } = reply("First line & more?\r\nSecond line", "Ann & Bo");
    expect(decodeURIComponent(url.pathname)).toBe(data.email);
    expect([...url.searchParams.keys()]).toEqual(["subject", "body"]);
    expect(url.searchParams.get("subject")).toBe(`Re: Your message to ${site.name}`);
    expect(url.searchParams.get("body")).toBe(
      "Hi Ann & Bo,\r\n\r\n\r\n\r\nYou wrote:\r\n> First line & more?\r\n> Second line",
    );
  });

  it("keeps the reply link short for long messages and survives malformed text", () => {
    const { href, url } = reply("💪".repeat(2000));
    expect(href.length).toBeLessThan(2000);
    expect(url.searchParams.get("body")).toMatch(/💪\.\.\.$/u);
    expect(reply("bad \ud800 text").url.searchParams.get("body")).toContain("bad \uFFFD text");
  });

  it("loads only images the site serves, from the site the form was sent from", () => {
    const { html } = contactEmail({ ...data, phone: "214-555-0142" });
    const sources = [...html.matchAll(/<img[^>]* src="([^"]*)"/g)].map((match) => match[1]!);
    expect(sources).toHaveLength(5);
    for (const source of sources) {
      expect(source).toMatch(/^https:\/\/example\.com\/images\/email\//);
      expect(existsSync(`public${new URL(source).pathname}`)).toBe(true);
    }
  });
});
