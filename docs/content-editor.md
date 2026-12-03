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

## Choose your editing layout

Use **Editing layout** to switch at any time. All layouts use the same draft,
autosave, undo history and publishing controls. Switching does not save a separate
copy, discard changes, or publish anything.

The editor starts with **A · Click to change**. Your choice is remembered in this
browser, across pages and visits. If browser storage is unavailable, the editor
tells you and keeps your choice for this visit. Only the layout preference is
stored there, not your draft.

### A: Click to change

Your site-styled page appears first. Select a heading, text or photo to open its
focused editing fields. Selecting a section's **Edit** button opens a choice of
its text and photos. **Choose text or photo from a list** offers the same targets
for keyboard and touch users, including content not currently visible on the
page. **Done** closes the fields and returns focus to the selection control.

On a phone, fields appear below the preview and selecting a target moves focus
there. The editing page selects content; it does not activate visitor links,
videos or forms. Use **Preview** to try visitor interactions.

### B: Form and preview

Edit labeled fields in section cards, in page order. Open a photo's disclosure
to replace it or adjust its crop. The live draft preview sits alongside the
cards on larger screens. On a phone, use **Edit fields** and **Show preview** to
switch views without losing your edits.

### C: Guided steps

1. Choose **Edit text** or **Replace a photo**. A job appears only when the page
   has supported targets for it. For example, a text-only page has no photo job.
2. Choose the specific content to change.
3. Make the change, then choose **Review draft**. Back buttons keep your edits.
4. Review the whole draft, including changes made in other layouts. You can make
   another change or use **Review & publish** after autosave succeeds.

Completing a guided job never publishes automatically. Product images, generated
video thumbnails, checkout and other protected behavior are not photo targets.

### Advanced: Full editor

Choose **Advanced · Full editor** for the page outline, section library,
reordering, duplication, removal, links, video settings, pricing details and page
style. On a phone, switch between **Outline**, **Canvas**, and **Inspector**.

Use **Above** or **Below** to insert a section at that position. Individual
trainers, client stories and gallery photos have their own arrangement tools.
**Page settings** controls the page name, search description, navigation choice,
colors and fonts. Low-contrast text and button combinations are reported and
cannot be published.

## Save, preview and publish

1. Draft changes save automatically after a short pause. Wait for **Saved · private
   draft**. **Save failed** means your work remains unsaved in this editor. Correct
   the problem, then open **More tools** and choose **Save now** to retry.
2. **Undo** and **Redo** recover changes from this editing session, even after
   switching layouts. **More tools** also contains published-version **History**.
3. **Preview** shows the draft at phone, tablet and desktop screen sizes using
   the same renderer as the public page. Links in visitor preview open separately.
4. Choose **Review & publish**, review the changes, then **Publish saved revision**.
   Publishing changes the entire saved page, not just the current field or job.
   Errors, unsaved edits and unresolved concurrent edits block publishing.
5. A successful publish followed by a failed visibility check says **Published;
   visibility not yet confirmed**. **Recheck** checks that revision without
   publishing again.

Page headings stay first. Contact forms must remain present. Shop's products,
stock and checkout stay protected under Stripe; use Advanced to add editorial
sections below the store. These protections are checked on the server as well
as in the editor.

## Create a page

1. Choose **Create page**, enter a title, a unique address such as `/pages/summer-bootcamp`, and a search description.
2. Adding the page to navigation is a separate checkbox. It takes effect only on publish.
3. Add pre-styled page header, text, photo-with-text, trainer, testimonial, gallery, and call-to-action sections. Use **Move up**, **Move down**, and **Remove** to arrange them. The design system supplies layout, spacing, heading structure, and responsive behavior; no code or freeform HTML is accepted.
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
