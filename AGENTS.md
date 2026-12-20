<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

- Site content/config (contact info, images, Shopify domains and API version) lives in packages/shared/src/site.ts so pages stay data-driven.
- Editable pages share one section renderer; D1 stores drafts and published versions, while private R2 stores original page photos, so preview and public output cannot diverge.
- The content editor's dev-only stand-in (packages/content/src/content-local.server.ts) supplies SQLite and a local photo folder in `vite dev` so the editor is testable before Cloudflare is connected; it must never activate in a build or under the test runner.
- Editorial composition uses shared validated content, session undo snapshots and three-way conflict review; saves keep D1 revision checks so concurrent work cannot silently overwrite another draft.
- Device previews portal the shared renderer into same-origin about:blank frames with copied site styles; real iframe viewport widths activate public breakpoints without exposing drafts through preview URLs.
- Track reusable original uploads in the private media index; store crops per image use and recheck live references on every public image request so removed photos cannot leak through immutable caches.
- Keep the Shopify storefront in a protected Shop slot below its heading; editorial changes use D1 while purchasing and nutrition behavior stay outside owner-editable content.
- Shopify admin owns products, inventory and new orders; old commerce APIs must not write to Stripe. Retain Stripe only for historical order summaries and in-flight webhooks.

## Web standards

- Follow HTML and CSS best practices and design for WCAG 2.1 AA accessibility:
  use semantic markup, accessible names, keyboard support, visible focus,
  sufficient contrast, reduced-motion support, and accessible media.
- Follow the current OWASP Top 10 for web applications when designing,
  implementing, and reviewing website features, and use the
  [OWASP Web Security Testing Guide](https://github.com/OWASP/wstg) to guide
  security testing.
