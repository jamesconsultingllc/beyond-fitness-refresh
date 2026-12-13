# Owner's guide: website content

## Try it in the sandbox preview

Before Cloudflare is connected, the running dev server stands in for the content database
with a local SQLite file and a local photo folder, and signs you in as the test admin. Open
`/admin/content` in the preview and the whole workflow works: edit, save draft, publish,
version history, restore, and photo upload.

That stand-in exists only while the dev server runs. A built deployment never uses it: it
requires the real Cloudflare database and bucket, and shows the normal sign-in.

## Open the editor

1. Sign in at `/admin` through the same Cloudflare Access sign-in used for Orders and Inventory.
2. Choose **Website content**. Pages use familiar names and show **Unpublished changes** when a saved draft exists.
3. Choose **Edit**, **Version history**, or **Create page**.
4. While signed in as an admin, an editable public page also shows **Edit this page**. That opens the same editor directly. Visitors never see this control.

## Update an existing page

1. Open the page and choose something in the **Page outline**, or click the photo, heading or button in the **Edit canvas**. Clicking Natasha's photo opens only Natasha's photo controls. The selection path shows where you are. On a phone, switch between **Outline**, **Canvas**, and **Inspector** without losing work.
2. Use **Above** or **Below** to open the section library at that position. Existing editorial pages now have the same insert, move, duplicate and remove tools as new pages. Choose an individual trainer, client story or gallery photo for its own move, duplicate and remove controls. **Undo** and **Redo** recover changes from this editing session, including removed photos and crops.
3. **Page settings & style** controls the page name, search description, navigation choice, colors, and fonts. The existing charcoal/copper palette, Manrope, and Barlow Condensed are the defaults. Any valid six-digit colors and any Google Font or installed font family can be used. Low-contrast text and button combinations are reported and cannot be published.
4. Draft changes save automatically after a short pause. Wait for **Saved · private draft**. **Save failed** means your work remains unsaved in this editor; correct the problem and use **Save draft** to retry. The public page does not change. **Preview** uses phone, tablet and desktop viewports with the live page's actual breakpoints. Links in visitor preview open separately; links in the edit canvas select instead of navigating.
5. Choose **Review & publish**, review the changes, then **Publish saved revision**. Publishing is separate from saving. A successful write followed by a failed visibility check says **Published; visibility not yet confirmed**; **Recheck** confirms that same revision without publishing again.
6. Page headings stay first and cannot be removed or duplicated. Contact forms must remain present. Shop's products and checkout stay protected under Stripe; editorial sections can be added below the store. These protections are checked when saving, not just hidden in the editor.

## Create a page

1. Choose **Create page**, enter a title, a unique address such as `/pages/summer-bootcamp`, and a search description.
2. Adding the page to navigation is a separate checkbox. It takes effect only on publish.
3. The page header is created automatically. Use **Add section here**, **Above**, or **Below** to add Text, Photo with text, Meet the trainers, Client stories, Photo collection, Invitation, Scripture, Video, Social post, What we offer, Documents, or Pricing sections on new or existing pages. Scripture includes editable verse text and a reference. New sections start with editable defaults; review document links, videos and prices before publishing. Use **Move up**, **Move down**, and **Remove** to arrange them. Page headings, contact forms and Shop checkout remain protected rather than library choices. The design system supplies layout, spacing, heading structure, and responsive behavior; no code or freeform HTML is accepted.
4. Save the draft, check phone and desktop previews, then publish.

## Size a photo

- Choose **Upload photo**. JPG, PNG, and WebP originals up to 5 MB are accepted and checked on the server. New uploads remain private while draft-only.
- **Choose existing photo** opens the reusable photo library, including older uploads. Replacing a use does not replace the original or any other use.
- **Show whole photo** fits the entire image without stretching or cropping.
- **Fill frame** crops without stretching. Use the left/right and top/bottom sliders (arrow keys also work) to place the important part, and check both phone and desktop previews.
- Click the focal-point frame to position the important part, or focus it and use the arrow keys. The trainer photo frame matches the trainer card's shape. The full page preview is the authoritative crop check.
- Add a useful photo description for alt text. Fit, focal position, description, and image reference are saved with that particular use in that page version. Editing one crop never changes another page or an older version.
- Photos are never deleted by the editor, so retained versions and drafts cannot lose their images.

## Restore a version

1. Choose **History** or **Version history**. The live version is labeled.
2. **Preview** opens that retained version with its original content, theme, photos, and crops.
3. **Restore as draft** copies it into the editor. If a draft or unsaved work exists, confirm before replacing it.
4. Publish the restored draft when ready. This creates a new version; it does not rewind version numbers.

The live version and its two predecessors are retained. After publishing versions 1–4, versions 2, 3, and 4 remain. Restoring version 2 leaves version 4 public. Publishing the restored draft creates version 5 and retains versions 3, 4, and 5.

## Concurrent editing

Each draft has a revision. If another admin or tab saves first, a comparison opens with **My unsaved draft** and **Newer saved draft**. Your work remains in the editor. Independent changes are combined; choose which version to keep for overlapping sections, page settings or section order. **Save reviewed combination** saves the reviewed result. **Download my unsaved work** provides a backup before making a choice. If the other editor saves again during review, another comparison is required rather than silently overwriting it.

## Formatted copy and layout

Text sections, photo-with-text sections and trainer biographies support paragraphs, subheadings, bold, italic, lists and links. Select text before choosing bold, italic or a link. Existing plain text continues to display normally. Section layout offers site width or full width, compact/default/roomy spacing, and left/right photos where applicable. Colors and fonts remain optional; site defaults are already supplied.

# Cloudflare setup (developer)

No production migration or deployment is performed by this change. Existing bindings remain `CONTENT_DB`; the new image binding is `CONTENT_IMAGES` everywhere, with different buckets selected for preview and production.

Exact resources:

| Purpose | Preview | Production |
| --- | --- | --- |
| D1 database (already configured) | `bpf-content-preview` (`1f65c723-9193-4ab2-87cb-b42d848d5d05`) | `bpf-content-prod` (`bc457aa7-551d-4e1b-9f6c-f5722d8b4f2a`) |
| R2 Standard bucket | `bpf-content-preview-images` | `bpf-content-production-images` |
| Worker binding | `CONTENT_DB`, `CONTENT_IMAGES` | `CONTENT_DB`, `CONTENT_IMAGES` |

Create each R2 bucket once. To apply migrations by hand from the project root, with Cloudflare authenticated:

```sh
bunx wrangler r2 bucket create bpf-content-preview-images
bun run build && bun run db:migrate
```

That applies all pending migrations to preview only. The additive `0003_content_media.sql` creates the private reusable-upload index, and `0004_shop_editorial.sql` registers Shop without overwriting an existing page. Seeds use `INSERT OR IGNORE`: rerunning setup does not overwrite drafts or edits. Existing Home, About, Testimonials, Gallery, Pricing, Contact, Equipment and Shop pages start as published version 1 only if not previously present.

For production, only after owner approval:

```sh
bunx wrangler r2 bucket create bpf-content-production-images
BPF_DEPLOY_TARGET=production bun run build && bun run db:migrate
```

Migrations normally run in Workers Builds, not by hand. Each deploy command (production, `develop` and branch previews) starts with `bun run db:migrate && `, which applies pending migrations to whichever `CONTENT_DB` the build selected, using the generated `.output/server/wrangler.json`. A failed migration stops the deploy, so new code never runs against an old schema. Migrations must stay additive: preview builds from every branch share `bpf-content-preview`, and the previous Worker version keeps serving until the deploy finishes.

`wrangler.jsonc` binds preview resources. `nitro.config.ts` selects the production D1 database and R2 bucket only for an explicit `BPF_DEPLOY_TARGET=production` build. Keep both R2 buckets private: draft images require verified admin authorization, and the public image endpoint serves only photos referenced by the live version.

Cloudflare Access must cover `/admin*` and `/api/admin*` as before. Every content, history, preview-image, upload, save, restore, publish, and verification endpoint also verifies the Access JWT in the Worker. Public pages contain no admin identity or draft content; the admin edit control is fetched client-side after the public HTML loads.

## Verification for this upgrade

Demonstrated in the local dev preview: clicking Natasha's photo, uploading the original trainer image as a new private original, setting its crop, inserting a client story immediately below the trainer section, autosaving and reloading the exact draft, undoing a section removal, publishing to `/about`, confirming stacked phone and two-column desktop trainer layouts, publishing four revisions and retaining only the newest three, restoring an older revision and its crop as a draft without changing the live revision, failed-save recovery, two-tab conflict review, and a failed visibility check followed by Recheck without another version. Original About content was republished afterward; test content was not left on the public page.

The local dev preview signs every browser in as a test admin, so it cannot demonstrate a genuinely signed-out Cloudflare visitor. Draft-only public image URLs returned 404 and public HTML stayed unchanged before publication; authentication denial is covered by automated endpoint tests. The actual signed-in/signed-out Cloudflare workflow remains unverified until preview Access, D1 migrations and R2 are connected. Real checkout remains unverified without a configured Stripe catalog and credentials. No production resource was migrated or deployed. The full automated suite passed (211 tests); no browser runtime errors occurred in the About benchmark. This is not a claim of a complete WCAG audit.
