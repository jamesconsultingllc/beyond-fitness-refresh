# Owner's guide: website content

## Try it locally

Run `bun run dev` at the repository root. Both Vite servers share a local SQLite file
and a local photo folder. Open `http://localhost:8080` for the public site and
`http://localhost:8081` for the editor, signed in as the test admin. Try edit, save draft, publish,
version history, restore, and photo upload.

That stand-in exists only while the dev server runs. A built deployment never uses it: it
requires the real Cloudflare database and bucket, and shows the normal sign-in.

## Open the editor

1. Sign in through Cloudflare Access on the separate admin site. Its home page opens `/admin/content`.
2. Choose **Website content**. Pages use familiar names and show **Unpublished changes** when a saved draft exists.
3. Choose **Edit**, **Version history**, or **Create page**.

The public site has no sign-in, admin banner or edit link; all editing happens on the admin site.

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

| Purpose            | Preview                                                        | Production                                                  |
| ------------------ | -------------------------------------------------------------- | ----------------------------------------------------------- |
| D1 database        | `bpf-content-preview` (`c1f6ff87-f560-489b-b61e-e9b9d49dad3f`) | `bpf-content-prod` (`6c7d78fb-c7ed-4986-966c-676d494daba2`) |
| R2 Standard bucket | `bpf-content-preview-images`                                   | `bpf-content-production-images`                             |
| Worker binding     | `CONTENT_DB`, `CONTENT_IMAGES`                                 | `CONTENT_DB`, `CONTENT_IMAGES`                              |

Use the existing private buckets. To apply migrations by hand from the project root, confirm Wrangler is signed in to Beyond Physical Fitness and build the **admin site** first:

```sh
bun run build:admin && bun run db:migrate
```

That applies all pending migrations to preview only. The additive `0003_content_media.sql` creates the private reusable-upload index, and `0004_shop_editorial.sql` registers Shop without overwriting an existing page. Seeds use `INSERT OR IGNORE`: rerunning setup does not overwrite drafts or edits. Existing Home, About, Testimonials, Gallery, Pricing, Contact, Equipment and Shop pages start as published version 1 only if not previously present.

For production, only after owner approval:

```sh
BPF_DEPLOY_TARGET=production bun run build:admin && bun run db:migrate
```

Only the admin deploy applies migrations, using `apps/admin/.output/server/wrangler.json`. A failed migration stops that deploy. Keep migrations additive: public previews read published content from the dev admin Worker, and the previous version keeps serving until deployment finishes.

`apps/admin/nitro.config.ts` selects production D1 and R2 only for an explicit `BPF_DEPLOY_TARGET=production` build. Keep both buckets private: draft images require verified admin authorization, and the public image endpoint serves only photos referenced by the live version.

### Public and admin Workers

In the Beyond Physical Fitness account, **Production** on a `-dev` Worker means its primary `develop` deployment, not the live site. Each site has its own source root and build. There is no combined deployment or runtime role switch.

| Environment | Public Worker                 | Admin Worker                        |
| ----------- | ----------------------------- | ----------------------------------- |
| Dev         | `beyond-physical-fitness-dev` | `beyond-physical-fitness-admin-dev` |
| Production  | `beyond-physical-fitness`     | `beyond-physical-fitness-admin`     |

`apps/public` serves the storefront, public content, contact form and checkout. It has no D1 or R2 bindings. Its `CONTENT_SERVICE` binding reads only published pages, navigation and live photos from the admin Worker in the same account, using a shared secret header. Browser headers and cookies are not forwarded.

`apps/admin` owns `CONTENT_DB`, `CONTENT_IMAGES`, its own assets, the editor and `/api/admin/*`. Keep the `workers.dev` hostname off. Preview URLs default to off in the Wrangler config; the setup script passes `BPF_ADMIN_PREVIEW_URLS_ENABLED=true` to dev Admin Builds only after verifying a `preview_worker` destination in the dev Access application. The Worker also verifies Access JWTs on admin pages and API requests. Dev Previews use the dev D1 and R2 resources and do not run migrations. Production Previews stay off. Writes stay on the admin origin, and the admin site offers the public site no credentialed cross-origin endpoint.

**Dev cutover:** Keep `dev.beyondphysicalfitness.com` on the public Worker. Add `admin-dev.beyondphysicalfitness.com` (no path) to the existing dev Access application, preserving all policies, providers, audience and existing destinations. Deploy and verify the admin Worker first. Only then retire the three temporary `admin_dev_*` redirects and the `100::` placeholder and attach `admin-dev.beyondphysicalfitness.com` directly to the admin Worker. Verify anonymous Access denial, authenticated editing, publication and public reads. Do not change the apex, `www`, email or production during dev cutover.

Run [`scripts/cloudflare-setup.ts`](#setup-script) to configure a pair. For a new Access app, it creates an Email PIN identity provider and a reusable policy limited to the addresses passed with `--admin-email`. It sets the secret `BPF_CONTENT_SERVICE_TOKEN` on both Workers, using one random value per pair and a different value for dev and production. It also sets `CF_ACCESS_TEAM_DOMAIN` (`https://falling-mud-a83d.cloudflareaccess.com`) and that environment's Access application `CF_ACCESS_AUD` on the admin Worker, and copies those Access secrets into the dev Admin Previews Base. Do not put secret values in repository files.

The generated config sets `SHOPIFY_STORE_DOMAIN` on both Workers: `bpf-development.myshopify.com` for dev and previews, and `ug26vv-6x.myshopify.com` for production. Only the public Worker serves the Shop and checkout, so only it needs the `SHOPIFY_STOREFRONT_ACCESS_TOKEN` secret; keep the token matched to that store.

Use the repository root as the Workers Builds working directory. These are the target settings, not a record of deployed changes. Use `--configure-builds` only after both apps and the current database IDs are on the selected remote branch. Do not switch the public Worker to a placeholder admin service.

| Branch    | Worker | Build command                                       | Deploy command                                                                               |
| --------- | ------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `develop` | Admin  | `bun run build:admin`                               | `bun run db:migrate && npx wrangler deploy --config apps/admin/.output/server/wrangler.json` |
| `develop` | Public | `bun run build:public`                              | `npx wrangler deploy --config apps/public/.output/server/wrangler.json`                      |
| `main`    | Admin  | `BPF_DEPLOY_TARGET=production bun run build:admin`  | `bun run db:migrate && npx wrangler deploy --config apps/admin/.output/server/wrangler.json` |
| `main`    | Public | `BPF_DEPLOY_TARGET=production bun run build:public` | `npx wrangler deploy --config apps/public/.output/server/wrangler.json`                      |

For dev branch Previews, Admin uses `bun run build:admin` and `npx wrangler preview --config apps/admin/.output/server/wrangler.json`. These Previews are Access-protected, share the dev D1 and R2 resources, and do not apply migrations. The Admin Worker's normal `workers.dev` URL stays off; Preview URLs are a separate setting. Production Admin Previews remain off.

The admin deploy runs `bun run db:migrate`, so the admin Worker's Workers Builds API token (**Settings → Build**) needs **Workers Scripts – Edit** and **D1 – Edit**. Cloudflare's generated build token has no D1 permission. When the setup script connects the admin Worker, it reuses the public Worker's build token; replace it there if that token lacks D1 Edit. This build token is separate from the setup script's `CLOUDFLARE_API_TOKEN`.

Dev public previews use `bun run build:public` and `npx wrangler preview --config apps/public/.output/server/wrangler.json`. They read from the stable dev admin Worker. A production CI build rejects non-main branches. Cloudflare applies Previews Base changes only to Previews created afterwards, so after changing preview build settings or secrets, delete affected existing dev Previews in the Cloudflare dashboard with `npx wrangler preview delete --worker-name <worker-name> --name <preview-name>`; the next push rebuilds them.

Production requires separate owner approval. Protect `admin.beyondphysicalfitness.com` with the production Access application before attaching that domain. Its audience and team domain must match the admin Worker's secrets. The paired public origin is `https://beyondphysicalfitness.com`.

### Setup script

`scripts/cloudflare-setup.ts` applies the settings above to one environment's pair. It is safe to rerun: it changes only what is missing or different, and never prints secret values. Cloudflare errors on requests that carry secrets show only the HTTP status and error codes. Without `--apply` it only lists the changes.

Both Workers must already exist in the Beyond Physical Fitness account. Deploy the public Worker first: its secrets cannot be set until it has code, and the script never uploads code to it. The admin Worker may have no code yet. If either Worker is missing, or the public Worker has no code, the script stops before changing anything.

1. Create a user API token under **My Profile → API Tokens** (Workers Builds rejects account-owned tokens). Give it these account permissions, limited to the Beyond Physical Fitness account: **Access: Apps and Policies – Edit**, **Access: Organizations, Identity Providers, and Groups – Write**, **Workers Scripts – Edit** and **Workers Builds Configuration – Edit**. The last permission is needed only with `--configure-builds`; without that flag the script does not read Workers Builds settings. Wrangler's login cannot manage Access or Workers Builds. This setup token is not the admin Worker's build token.
2. Load it in PowerShell without echoing it, then preview and apply:

   ```powershell
   $env:CLOUDFLARE_API_TOKEN = Read-Host -MaskInput "Cloudflare API token"
   node scripts/cloudflare-setup.ts production
   node scripts/cloudflare-setup.ts production --apply --admin-email owner@example.com
   # Only after both apps are on the remote main branch and rollout is approved:
   node scripts/cloudflare-setup.ts production --apply --configure-builds
   ```

For the chosen environment (`dev` or `production`) the script:

- For new setups, creates an Email PIN identity provider, a reusable Access policy limited to the `--admin-email` addresses and a self-hosted Access application for the entire admin hostname (8-hour session, HTTP-only cookie). It does not rewrite existing policies or email recipients. If a reusable policy with the script's name already exists, for example after an interrupted run, it is reused only when it allows exactly the `--admin-email` addresses with no other rules; otherwise the script stops so you can review or delete it.
- Uploads a private placeholder that returns 503 to an admin Worker that has never been deployed, so its secrets can be set before the first build. Keeps the admin `workers.dev` hostname off, passes the dev Admin Preview URL build flag only when the Access app protects that Worker with a `preview_worker` destination, and keeps production Preview URLs off.
- Generates `BPF_CONTENT_SERVICE_TOKEN` and sets the same value on the public Worker, its dev Previews Base and the admin Worker whenever any of them lacks it. `--rotate-service-token` replaces it everywhere. Published content on the public site is unavailable from when the admin copy is removed until the new value reaches the admin Worker, so rotate during a maintenance window. The admin copy is removed first and written last, so if a run is interrupted, rerunning it generates a fresh value for all three and restores published content. Existing dev Previews keep the old value; the script warns when that happens with the delete command to run for each one.
- Sets `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` on the admin Worker (and the dev Admin Previews Base), and `SHOPIFY_STOREFRONT_ACCESS_TOKEN` on the public Worker (and dev Public Previews Base) only when it is missing. In that case, first load the store's token with `$env:SHOPIFY_STOREFRONT_ACCESS_TOKEN = Read-Host -MaskInput "Storefront token"`.
- Leaves Workers Builds untouched, without reading its settings, unless `--configure-builds` is explicitly supplied. It then saves the settings in the table above, connecting the admin Worker to its public Worker's repository and branch. It warns when the change leaves existing dev Previews on old build settings and when the admin build token needs D1 Edit.

The script reports missing Access destinations and blocks build configuration for an existing application without whole-host coverage: a public destination for the admin hostname with no path, or, for an application without destinations, the hostname in its legacy self-hosted domains. In dev, it also blocks Preview build setup unless the Access app has a `preview_worker` destination for the admin Worker. Add the missing destination to the matching Access application before enabling previews. DNS and custom domain changes are separate.

## Verification for this upgrade

Demonstrated in the local dev preview: clicking Natasha's photo, uploading the original trainer image as a new private original, setting its crop, inserting a client story immediately below the trainer section, autosaving and reloading the exact draft, undoing a section removal, publishing to `/about`, confirming stacked phone and two-column desktop trainer layouts, publishing four revisions and retaining only the newest three, restoring an older revision and its crop as a draft without changing the live revision, failed-save recovery, two-tab conflict review, and a failed visibility check followed by Recheck without another version. Original About content was republished afterward; test content was not left on the public page.

The local dev preview signs every browser in as a test admin, so it cannot demonstrate a genuinely signed-out Cloudflare visitor. Draft-only public image URLs returned 404 and public HTML stayed unchanged before publication; authentication denial is covered by automated endpoint tests. Verify the signed-in and signed-out Cloudflare workflow after dev Access, D1 migrations and R2 are connected. Test checkout separately with the development Shopify store. This is not a claim of a complete WCAG audit.
