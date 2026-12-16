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
  teal: "#102324",
  foreground: "#f5f1ec",
  muted: "#c3bdb6",
  copper: "#e4a885",
  copperText: "#834a2b",
  onCopper: "#15110d",
  ink: "#24231f",
  rule: "#ddd9d5",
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
  `<td bgcolor="${primary ? color.copper : "#ffffff"}" style="border:2px solid ${primary ? color.copper : color.copperText};border-radius:6px;mso-padding-alt:12px 20px;"><a href="${href}" style="display:inline-block;padding:12px 20px;${bodyFont}font-size:16px;line-height:20px;font-weight:bold;color:${primary ? color.onCopper : color.copperText};text-decoration:none;white-space:nowrap;">${label}</a></td>`;

const detail = (label: string, value: string, href: string | null) =>
  `<tr>
<th scope="row" align="left" valign="top" width="72" style="width:72px;padding:6px 0;${bodyFont}font-size:15px;line-height:24px;font-weight:normal;color:#5f5a54;">${label}</th>
<td valign="top" style="padding:6px 0;${bodyFont}font-size:15px;line-height:24px;color:${color.ink};${wrap}">${href ? `<a href="${href}" style="color:${color.copperText};text-decoration:underline;">${escapeHtml(value)}</a>` : escapeHtml(value)}</td>
</tr>`;

export function contactEmail(data: ContactSubmission) {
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
  const logo = escapeHtml(site.logo.replace("rs=w:1400", "rs=w:320"));

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(subject)}</title>
<style>
@media (max-width:480px) {
  .logo-cell { width:100px !important; }
  .logo { width:84px !important; height:84px !important; }
  .headline { font-size:25px !important; line-height:29px !important; }
}
</style>
</head>
<body style="margin:0;padding:0;background-color:${color.background};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${color.background}" style="background-color:${color.background};">
<tr><td align="center" style="padding:24px 12px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;table-layout:fixed;">
<tr><td bgcolor="${color.teal}" style="padding:28px 24px;background-color:${color.teal};border-bottom:4px solid ${color.copper};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;">
<tr>
<td class="logo-cell" width="132" valign="middle" style="width:132px;"><img class="logo" src="${logo}" width="112" height="112" alt="${escapeHtml(site.name)}" style="display:block;width:112px;height:112px;border:0;border-radius:56px;${bodyFont}font-size:16px;line-height:20px;color:${color.copper};"></td>
<td valign="middle"><h1 class="headline" style="margin:0;${displayFont}font-size:32px;line-height:36px;font-weight:bold;color:${color.foreground};${wrap}">${name} sent you a message</h1></td>
</tr>
</table>
</td></tr>
<tr><td bgcolor="#ffffff" style="padding:32px 24px;background-color:#ffffff;">
<p style="margin:0 0 28px;${bodyFont}font-size:18px;line-height:29px;color:${color.ink};${wrap}">${escapeHtml(data.message).replace(/\r\n|\r|\n/g, "<br>")}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0">
<tr>${button(escapeHtml(replyHref(data)), "Reply by email", true)}${tel ? `<td width="12" style="width:12px;font-size:0;">&nbsp;</td>${button(tel, "Call", false)}` : ""}</tr>
</table>
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;margin-top:28px;padding-top:14px;border-top:1px solid ${color.rule};">
${detail("Name", data.name, null)}
${detail("Email", data.email, mailto)}
${data.phone ? detail("Phone", data.phone, tel) : ""}
</table>
</td></tr>
<tr><td style="padding:20px 24px;${bodyFont}font-size:14px;line-height:21px;color:${color.muted};">Sent from the contact form on the ${escapeHtml(site.name)} website. Replies to this email go to the visitor.</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
  return { subject, text, html };
}
