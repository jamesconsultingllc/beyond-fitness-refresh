import { emailHtml } from "./email-template.server";
import { site } from "@bpf/shared/site";

/** An email from the business to a client, in the same design as the contact form email. */
export function clientEmail(
  {
    subject,
    headline,
    intro,
    message,
    action = { label: "Email us", href: `mailto:${site.email}` },
  }: {
    subject: string;
    headline: string;
    intro: string;
    message: string;
    action?: { label: string; href: string };
  },
  origin: string,
) {
  const footer = `${site.name}\n${site.address}`;
  const text = [
    headline,
    intro,
    "",
    message,
    "",
    `${action.label}: ${action.href.replace(/^mailto:/, "")}`,
    "",
    `Email: ${site.email}`,
    `Phone: ${site.phone}`,
    "",
    footer,
  ].join("\n");
  const html = emailHtml(
    {
      subject,
      headline,
      intro,
      message,
      details: [
        { icon: "email", label: "Email", value: site.email, href: `mailto:${site.email}` },
        { icon: "phone", label: "Phone", value: site.phone, href: site.phoneHref },
      ],
      actions: [action, { label: "Call us", href: site.phoneHref }],
      footer,
    },
    origin,
  );
  return { subject, text, html };
}
