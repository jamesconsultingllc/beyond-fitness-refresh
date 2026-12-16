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

export function contactEmail(data: ContactSubmission) {
  const paragraph = "margin:0 0 24px;color:#f5f2ee;overflow-wrap:anywhere;word-break:break-word;";
  const heading = "margin:0 0 8px;font-size:18px;line-height:1.6;color:#dfb58e;";
  const field = (label: string, value: string) =>
    `<h2 style="${heading}">${label}</h2><p style="${paragraph}">${escapeHtml(value).replace(/\r\n|\r|\n/g, "<br>")}</p>`;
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
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#20211f;color:#f5f2ee;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#20211f" style="background-color:#20211f;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#30312e" style="width:100%;max-width:600px;table-layout:fixed;background-color:#30312e;border-top:4px solid #dfb58e;">
<tr><td style="padding:24px;color:#f5f2ee;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;overflow-wrap:anywhere;word-break:break-word;">
<p style="margin:0 0 12px;color:#dfb58e;font-weight:bold;">${escapeHtml(site.name)}</p>
<h1 style="margin:0 0 16px;color:#f5f2ee;font-size:28px;line-height:1.3;">New website inquiry</h1>
<p style="${paragraph}">A visitor sent a message through the website contact form.</p>
${field("Name", data.name)}
${field("Email", data.email)}
${data.phone ? field("Phone", data.phone) : ""}
${field("Message", data.message)}
<p style="margin:0;color:#f5f2ee;"><a href="${escapeHtml(`mailto:${encodeURIComponent(data.email)}`)}" style="display:inline-block;padding:10px 0;color:#dfb58e;text-decoration:underline;">Reply to ${escapeHtml(data.email)}</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return { subject, text, html };
}
