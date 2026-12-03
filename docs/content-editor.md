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

1. Open the page and choose a section in the left-hand list, or choose its **Edit** button in the preview. On a phone, switch between **Preview**, **Sections**, and **Edit fields**.
2. Change the labeled fields. The home welcome, trainers, testimonials, galleries, scripture, contact details, and training prices all retain their current content.
3. **Page settings & style** controls the page name, search description, navigation choice, colors, and fonts. The existing charcoal/copper palette, Manrope, and Barlow Condensed are the defaults. Any valid six-digit colors and any Google Font or installed font family can be used. Low-contrast text and button combinations are reported and cannot be published.
4. **Preview** includes unsaved work. **Save draft** stores the work without changing the public page. **Publish** publishes the saved draft as a new numbered version.
5. After publishing, the editor checks the public address and revision. It reports **Published to preview** outside production or **Your page is live** on the production domain. If it cannot confirm visibility, use **Recheck**; this does not create another version.

## Create a page

1. Choose **Create page**, enter a title, a unique address such as `/pages/summer-bootcamp`, and a search description.
2. Adding the page to navigation is a separate checkbox. It takes effect only on publish.
3. Add pre-styled page header, text, photo-with-text, trainer, testimonial, gallery, and call-to-action sections. Use **Move up**, **Move down**, and **Remove** to arrange them. The design system supplies layout, spacing, heading structure, and responsive behavior; no code or freeform HTML is accepted.
4. Save the draft, check phone and desktop previews, then publish.

## Size a photo

- Choose **Upload photo**. JPG, PNG, and WebP originals up to 5 MB are accepted and checked on the server. New uploads remain private while draft-only.
- **Show whole photo** fits the entire image without stretching or cropping.
- **Fill frame** crops without stretching. Use the left/right and top/bottom sliders (arrow keys also work) to place the important part, and check both phone and desktop previews.
- Add a useful photo description for alt text. Fit, focal position, description, and image reference are saved with that particular use in that page version. Editing one crop never changes another page or an older version.
- Photos are never deleted by the editor, so retained versions and drafts cannot lose their images.

## Restore a version

1. Choose **History** or **Version history**. The live version is labeled.
2. **Preview** opens that retained version with its original content, theme, photos, and crops.
3. **Restore as draft** copies it into the editor. If a draft or unsaved work exists, confirm before replacing it.
4. Publish the restored draft when ready. This creates a new version; it does not rewind version numbers.

The live version and its two predecessors are retained. After publishing versions 1–4, versions 2, 3, and 4 remain. Restoring version 2 leaves version 4 public. Publishing the restored draft creates version 5 and retains versions 3, 4, and 5.

## Concurrent editing

Each draft has a revision. If another admin or browser tab saves first, the older editor stops instead of overwriting it. Reload, review the newer work, and then make the intended change.

# Cloudflare setup (developer)

No production migration or deployment is performed by this change. Existing bindings remain `CONTENT_DB`; the new image binding is `CONTENT_IMAGES` everywhere, with different buckets selected for preview and production.

Exact resources:

| Purpose | Preview | Production |
| --- | --- | --- |
| D1 database (already configured) | `bpf-content-preview` (`1f65c723-9193-4ab2-87cb-b42d848d5d05`) | `bpf-content-prod` (`bc457aa7-551d-4e1b-9f6c-f5722d8b4f2a`) |
| R2 Standard bucket | `bpf-content-preview-images` | `bpf-content-production-images` |
| Worker binding | `CONTENT_DB`, `CONTENT_IMAGES` | `CONTENT_DB`, `CONTENT_IMAGES` |

From the project root, with Cloudflare authenticated:

```sh
bunx wrangler r2 bucket create bpf-content-preview-images
bunx wrangler d1 migrations apply bpf-content-preview --remote
```

That applies `migrations/0001_content_editor.sql` and `migrations/0002_seed_pages.sql` to preview only. The seed uses `INSERT OR IGNORE`: rerunning setup does not overwrite drafts or edits. Existing Home, About, Testimonials, Gallery, Pricing, Contact, and Equipment pages start as published version 1.

For production, only after owner approval:

```sh
bunx wrangler r2 bucket create bpf-content-production-images
bunx wrangler d1 migrations apply bpf-content-prod --remote
```

`wrangler.jsonc` binds preview resources. `nitro.config.ts` selects the production D1 database and R2 bucket only for an explicit `BPF_DEPLOY_TARGET=production` build. Keep both R2 buckets private: draft images require verified admin authorization, and the public image endpoint serves only photos referenced by the live version.

Cloudflare Access must cover `/admin*` and `/api/admin*` as before. Every content, history, preview-image, upload, save, restore, publish, and verification endpoint also verifies the Access JWT in the Worker. Public pages contain no admin identity or draft content; the admin edit control is fetched client-side after the public HTML loads.
