import type { ContactSubmission } from "./contact";
import { site } from "./site";

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );

/** Site palette (src/styles.css) as hex, because email clients don't support oklch. */
const color = {
  background: "#161613",
  teal: "#172d30",
  foreground: "#f5f1ec",
  muted: "#c3bdb6",
  copper: "#e4a885",
  onCopper: "#15110d",
};
const bodyFont = "font-family:Arial,Helvetica,sans-serif;";
const displayFont = "font-family:'Arial Narrow','Roboto Condensed',Arial,Helvetica,sans-serif;";
const wrap = "overflow-wrap:anywhere;word-break:break-word;";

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

const button = (href: string, label: string, primary: boolean) =>
  `<td bgcolor="${primary ? color.copper : color.background}" style="border:2px solid ${color.copper};border-radius:26px;mso-padding-alt:12px 24px;"><a href="${href}" style="display:inline-block;padding:12px 24px;${bodyFont}font-size:16px;line-height:20px;font-weight:bold;color:${primary ? color.onCopper : color.copper};text-decoration:none;white-space:nowrap;">${label}</a></td>`;

const detail = (icon: string, label: string, value: string, href: string | null) =>
  `<tr>
<td width="60" valign="middle" style="width:60px;padding:8px 0;"><img src="${icon}" width="44" height="44" alt="" style="display:block;border:0;"></td>
<td valign="middle" style="padding:8px 0;${bodyFont}font-size:17px;line-height:24px;font-weight:bold;color:${color.foreground};${wrap}"><span style="font-size:14px;line-height:20px;font-weight:normal;color:${color.muted};">${label}</span><br>${href ? `<a href="${href}" style="color:${color.foreground};text-decoration:underline;">${escapeHtml(value)}</a>` : escapeHtml(value)}</td>
</tr>`;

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

  const name = escapeHtml(data.name);
  const mailto = escapeHtml(`mailto:${encodeURIComponent(data.email)}`);
  const tel = phoneHref(data.phone);
  // Inbox preview line. Array.from keeps emoji whole when shortening.
  const preview = escapeHtml(Array.from(data.message.replace(/\s+/g, " ")).slice(0, 140).join(""));
  const image = (file: string) => escapeHtml(`${origin}/images/email/${file}`);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(subject)}</title>
<style>
@media (max-width:480px) {
  .headline { font-size:42px !important; line-height:44px !important; }
  .logo { width:260px !important; }
}
</style>
</head>
<body style="margin:0;padding:0;background-color:${color.background};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${color.background}" style="background-color:${color.background};">
<tr><td align="center">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;table-layout:fixed;">
<tr><td style="padding:20px 24px;"><img class="logo" src="${image("logo.png")}" width="311" alt="${escapeHtml(site.name)}" style="display:block;width:311px;max-width:100%;height:auto;border:0;${bodyFont}font-size:22px;line-height:28px;font-weight:bold;color:${color.copper};"></td></tr>
<tr><td style="font-size:0;line-height:0;"><img src="${image("header.jpg")}" width="600" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>
<tr><td style="padding:20px 24px 36px;">
<h1 class="headline" style="margin:0 0 8px;${displayFont}font-size:54px;line-height:56px;font-weight:bold;text-transform:uppercase;color:${color.copper};">New inquiry</h1>
<p style="margin:0 0 24px;${bodyFont}font-size:20px;line-height:28px;font-weight:bold;color:${color.foreground};${wrap}">${name} sent you a message</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;">
<tr><td bgcolor="${color.teal}" style="padding:22px 24px;background-color:${color.teal};border-radius:8px;${bodyFont}font-size:17px;line-height:28px;color:${color.foreground};${wrap}">${escapeHtml(data.message).replace(/\r\n|\r|\n/g, "<br>")}</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;margin:20px 0 24px;">
${detail(image("name.png"), "Name", data.name, null)}
${detail(image("email.png"), "Email", data.email, mailto)}
${data.phone ? detail(image("phone.png"), "Phone", data.phone, tel) : ""}
</table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0">
<tr>${button(escapeHtml(replyHref(data)), "Reply by email", true)}${tel ? `<td width="12" style="width:12px;font-size:0;">&nbsp;</td>${button(tel, "Call", false)}` : ""}</tr>
</table>
</td></tr>
<tr><td style="padding:20px 24px 32px;border-top:1px solid #3a3a35;${bodyFont}font-size:14px;line-height:21px;color:${color.muted};">Sent from the contact form on the ${escapeHtml(site.name)} website. Replies to this email go to the visitor.</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
  return { subject, text, html };
}
