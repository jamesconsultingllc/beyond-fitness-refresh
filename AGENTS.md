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

## Integration and E2E tests

Unit tests alone don't make a feature complete here. Which suites a change needs:

| Suite | Required when | How to run | Where it runs |
|---|---|---|---|
| Integration | Any change to server code: content storage (D1 and R2), admin sign-in, the contact form, Shopify or Stripe webhooks. Use local stand-ins, never live orders or customer data | `bun run test` runs what exists today, in `tests/` | By hand. This repository has no CI yet |
| E2E | Any new or changed page or user flow, and always for shopping up to checkout, the contact form, and editing and publishing content. Each flow needs its happy path, its main error and an accessibility check | `bun run test:e2e` runs what exists today, in `e2e/` (shop paging). The first change to another flow adds its tests | By hand. This repository has no CI yet |

### When work is Done

- A work item is Done only when every suite its change needs, from the table above, has run and passed
  on the final code. Link the run, or paste the result, in the work item.
- A skipped, cancelled or missing run is not a pass. Check that the job really ran.
- If a suite can't run yet, leave the work item open, say why in it, and link the work item that
  will fix the suite. Only the owner can accept the gap, and that decision is recorded in the item.
- Never skip, weaken or delete a scenario to get a green run. A flaky scenario gets its own work item.
- A change that doesn't alter behavior, such as docs or a refactor, needs no new scenarios, but the
  existing suites must still pass.
