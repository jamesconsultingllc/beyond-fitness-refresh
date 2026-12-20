import type { ContactSubmission } from "@bpf/shared/contact";
import { emailHtml } from "./email-template.server";
import { site } from "@bpf/shared/site";

/** A tel: link only when the whole value is a phone number; visitors can type anything. */
function phoneHref(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (!/^\+?[\d\s().-]+$/.test(phone) || digits.length < 7 || digits.length > 15) return null;
  return `tel:${phone.startsWith("+") ? "+" : ""}${digits}`;
}

/** Some mail apps drop or cut mailto: links over about 2,000 characters. */
const MAX_QUOTE_LENGTH = 1200;

/**
 * Buttons can't trigger a mail app's own Reply, so open a new message that reads like one:
 * addressed to the visitor, with a subject, greeting and their message quoted.
 */
function replyHref(data: ContactSubmission) {
  // encodeURIComponent throws on unpaired surrogates.
  const encode = (value: string) => encodeURIComponent(value.replace(/\p{Cs}/gu, "\uFFFD"));
  const quoted = data.message
    .split(/\r\n|\r|\n/)
    .map((line) => `> ${line}`)
    .join("\r\n");
  let quote = "";
  for (const character of quoted) {
    const next = encode(character);
    if (quote.length + next.length > MAX_QUOTE_LENGTH) {
      quote += encode("...");
      break;
    }
    quote += next;
  }
  const subject = encode(`Re: Your message to ${site.name}`);
  const intro = encode(`Hi ${data.name},\r\n\r\n\r\n\r\nYou wrote:\r\n`);
  return `mailto:${encode(data.email)}?subject=${subject}&body=${intro}${quote}`;
}

/** `origin` is the site the form was sent from; it serves the images in public/images/email. */
export function contactEmail(data: ContactSubmission, origin: string) {
  const subject = `${site.name}: new website inquiry`;
  const text = [
    subject,
    "",
    `Name: ${data.name}`,
    `Email: ${data.email}`,
    ...(data.phone ? [`Phone: ${data.phone}`] : []),
    "",
    "Message:",
    data.message,
    "",
    `Reply to: ${data.email}`,
  ].join("\n");

  const tel = phoneHref(data.phone);
  const html = emailHtml(
    {
      subject,
      headline: "New inquiry",
      intro: `${data.name} sent you a message`,
      message: data.message,
      details: [
        { icon: "name", label: "Name", value: data.name },
        {
          icon: "email",
          label: "Email",
          value: data.email,
          href: `mailto:${encodeURIComponent(data.email)}`,
        },
        ...(data.phone
          ? [{ icon: "phone" as const, label: "Phone", value: data.phone, href: tel }]
          : []),
      ],
      actions: [
        { label: "Reply by email", href: replyHref(data) },
        ...(tel ? [{ label: "Call", href: tel }] : []),
      ],
      footer: `Sent from the contact form on the ${site.name} website. Replies to this email go to the visitor.`,
    },
    origin,
  );
  return { subject, text, html };
}
