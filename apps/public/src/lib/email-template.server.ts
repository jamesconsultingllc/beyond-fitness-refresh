import { site } from "@bpf/shared/site";

/** Every value is plain text; the template escapes it. */
export type EmailDetail = {
  /** File name in public/images/email. */
  icon: "name" | "email" | "phone";
  label: string;
  value: string;
  href?: string | null;
};
export type EmailContent = {
  subject: string;
  headline: string;
  intro: string;
  /** Line breaks are kept. */
  message: string;
  details: EmailDetail[];
  /** The first button is filled, the rest are outlined. */
  actions: { label: string; href: string }[];
  footer: string;
};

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

const lines = (value: string) => escapeHtml(value).replace(/\r\n|\r|\n/g, "<br>");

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

const button = (href: string, label: string, primary: boolean) =>
  `<td bgcolor="${primary ? color.copper : color.background}" style="border:2px solid ${color.copper};border-radius:26px;mso-padding-alt:12px 24px;"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 24px;${bodyFont}font-size:16px;line-height:20px;font-weight:bold;color:${primary ? color.onCopper : color.copper};text-decoration:none;white-space:nowrap;">${escapeHtml(label)}</a></td>`;

const detail = (icon: string, { label, value, href }: EmailDetail) =>
  `<tr>
<td width="60" valign="middle" style="width:60px;padding:8px 0;"><img src="${icon}" width="44" height="44" alt="" style="display:block;border:0;"></td>
<td valign="middle" style="padding:8px 0;${bodyFont}font-size:17px;line-height:24px;font-weight:bold;color:${color.foreground};${wrap}"><span style="font-size:14px;line-height:20px;font-weight:normal;color:${color.muted};">${escapeHtml(label)}</span><br>${href ? `<a href="${escapeHtml(href)}" style="color:${color.foreground};text-decoration:underline;">${escapeHtml(value)}</a>` : escapeHtml(value)}</td>
</tr>`;

/**
 * The branded HTML shared by every email the site sends. `origin` is the site that serves the
 * images in public/images/email, so it must stay online for as long as the emails are read.
 */
export function emailHtml(content: EmailContent, origin: string) {
  // Inbox preview line. Array.from keeps emoji whole when shortening.
  const preview = Array.from(content.message.replace(/\s+/g, " ")).slice(0, 140).join("");
  const image = (file: string) => escapeHtml(`${origin}/images/email/${file}`);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(content.subject)}</title>
<style>
@media (max-width:480px) {
  .headline { font-size:42px !important; line-height:44px !important; }
  .logo { width:260px !important; }
}
</style>
</head>
<body style="margin:0;padding:0;background-color:${color.background};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${color.background}" style="background-color:${color.background};">
<tr><td align="center">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;table-layout:fixed;">
<tr><td style="padding:20px 24px;"><img class="logo" src="${image("logo.png")}" width="311" alt="${escapeHtml(site.name)}" style="display:block;width:311px;max-width:100%;height:auto;border:0;${bodyFont}font-size:22px;line-height:28px;font-weight:bold;color:${color.copper};"></td></tr>
<tr><td style="font-size:0;line-height:0;"><img src="${image("header.jpg")}" width="600" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>
<tr><td style="padding:20px 24px 36px;">
<h1 class="headline" style="margin:0 0 8px;${displayFont}font-size:54px;line-height:56px;font-weight:bold;text-transform:uppercase;color:${color.copper};">${escapeHtml(content.headline)}</h1>
<p style="margin:0 0 24px;${bodyFont}font-size:20px;line-height:28px;font-weight:bold;color:${color.foreground};${wrap}">${escapeHtml(content.intro)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;">
<tr><td bgcolor="${color.teal}" style="padding:22px 24px;background-color:${color.teal};border-radius:8px;${bodyFont}font-size:17px;line-height:28px;color:${color.foreground};${wrap}">${lines(content.message)}</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;margin:20px 0 24px;">
${content.details.map((item) => detail(image(`${item.icon}.png`), item)).join("\n")}
</table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0">
<tr>${content.actions.map((action, index) => button(action.href, action.label, index === 0)).join(`<td width="12" style="width:12px;font-size:0;">&nbsp;</td>`)}</tr>
</table>
</td></tr>
<tr><td style="padding:20px 24px 32px;border-top:1px solid #3a3a35;${bodyFont}font-size:14px;line-height:21px;color:${color.muted};">${lines(content.footer)}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}
