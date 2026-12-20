// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clientEmail } from "../../apps/public/src/lib/client-email.server";
import { emailConfig, site } from "@bpf/shared/site";

describe("Client email template", () => {
  it("matches the fill-in copy saved for Gmail and mailing tools", async () => {
    const { html } = clientEmail(
      {
        subject: "[Subject]",
        headline: "[Headline]",
        intro: "Hi [first name],",
        message:
          "[Write your message here.]\n\n[Add another paragraph, or delete this line.]\n\n[Your name]",
      },
      emailConfig.imageOrigin,
    );
    // After an intended design change, update the saved copy with: bun run test -u
    await expect(html).toMatchFileSnapshot("../../docs/email-templates/client-email.html");
  });

  it("escapes content and includes the business contact details in both alternatives", () => {
    const email = clientEmail(
      {
        subject: "Welcome",
        headline: "Welcome <b>",
        intro: "Hi Ann & Bo,",
        message: "Line one\nLine <two>",
        action: { label: "Book", href: "https://example.com/?a=1&b=2" },
      },
      "https://example.com",
    );
    expect(email.html).toContain("Welcome &lt;b&gt;</h1>");
    expect(email.html).toContain("Hi Ann &amp; Bo,");
    expect(email.html).toContain("Line one<br>Line &lt;two&gt;");
    expect(email.html).toContain('href="https://example.com/?a=1&amp;b=2"');
    for (const value of [site.email, site.phone, site.address]) {
      expect(email.html).toContain(value);
      expect(email.text).toContain(value);
    }
    expect(email.text).toContain("Book: https://example.com/?a=1&b=2");
  });
});
