# Shop admin roadmap

Stripe is the back end: products, prices, photos (Stripe-hosted files), stock (Price metadata) and orders all
live in Stripe; the site has no database. Each milestone is pushed to `feature/storefront-ui`
on its own and manually tested on the Preview before the next one starts.

| #    | Milestone                   | What ships                                                                                                                                                                                                                                    | Test on the Preview                                                                                                                                      |
| ---- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 ✅ | **Catalog from Stripe**     | Shop, cart and checkout read products from Stripe (`shop=true` products, cached ~60 s). Hardcoded products removed from `site.ts`. Products managed in the Stripe Dashboard.                                                                  | Edit a product in the Dashboard → shop updates within a minute; hide/show via `shop` metadata; sold-out size; full checkout still works.                 |
| 2 ✅ | **Admin shell + Inventory** | `/admin` behind **Cloudflare Access** (one-time email code / Google; Worker also verifies the Access JWT). Inventory page: every item and size, "In stock" editable, Available / Low / Sold out, Save writes to Stripe and restores sold-out. | Incognito can't reach `/admin` or `/api/admin/*`; signed in, change stock → `stock.sh list` and the shop agree; restock a sold-out size → buyable again. |
| 3 ✅ | **Products**                | Create / edit products in the admin: name, description, photo URL, sizes, prices, visible in shop, order. Price changes create a new Stripe price and archive the old one. Product **Archive**.                                               | Create a product with sizes in the admin → appears in the shop → buy it; change a price → new price charged, old one archived; hide → disappears.        |
| 4    | **Photo uploads**           | Upload product photos from the admin **into Stripe** (Files API, purpose `product_image`, plus a public File Link) and set them as the product image. No extra storage service; same as uploading in the Dashboard.                           | Upload a photo → shows in the shop and on Stripe Checkout.                                                                                               |
| 5 ✅ | **Orders**                  | Orders page: paid orders with items, ship-to address (admin only), `fulfillment_status`; **Mark shipped** (optional tracking number).                                                                                                         | Buy → order shows "Ready to ship" → mark shipped → status updates in Stripe metadata.                                                                    |

## Admin sign-in (Cloudflare Access) — set up before testing milestone 2

The admin lives at `/admin` (redirects to `/admin/inventory`); its data comes from
`/api/admin/*`. Two layers protect it:

1. **Cloudflare Access** in front of `/admin*` and `/api/admin*`: nobody reaches the app
   without signing in (one-time code emailed to an allowed address, or Google).
2. **The Worker re-checks every admin API request** (`src/lib/admin-auth.server.ts`): it
   verifies the Access token's RS256 signature against the team's published keys, the exact
   issuer, this app's AUD tag and expiry. No token → 401, bad token → 403, Access not
   configured → 500 (fails closed). Writes must also be same-origin JSON (blocks cross-site
   form posts). Stock changes are logged with the admin's email.

### Dev hostnames

`beyondphysicalfitness.com` is back on GoDaddy DNS (the client's live site), so dev runs on a
subdomain of `jamesconsulting.biz` (on Cloudflare):

| Host                                     | Serves                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| `bpf.jamesconsulting.biz`                | dev Worker `beyond-fitness-refresh-dev` (the `develop` branch) — client testing |
| `<preview-name>.bpf.jamesconsulting.biz` | branch Previews, e.g. `feature-storefront-ui.bpf.jamesconsulting.biz`           |

Setup: Workers & Pages → `beyond-fitness-refresh-dev` → **Domains → + Add Domain** →
`bpf.jamesconsulting.biz`, **Enable for: Production and Preview**. Cloudflare creates the
wildcard DNS record and certificate for `*.bpf.jamesconsulting.biz` (the first certificate can
take a while after the first Preview). Check the exact Preview name in the Worker's Preview
dropdown.

### Steps (Access)

1. Zero Trust team: `https://jamesconsulting.cloudflareaccess.com` (exists). Login method:
   **One-time PIN** (or Google).
2. **Access controls → Applications → Add an application → Self-hosted and private**:
   - Name: `BPF shop admin (dev)`.
   - **Public hostnames** (Domain `jamesconsulting.biz`), four rows:

     | Subdomain | Path        |
     | --------- | ----------- |
     | `bpf`     | `admin`     |
     | `bpf`     | `api/admin` |
     | `*.bpf`   | `admin`     |
     | `*.bpf`   | `api/admin` |

     A path covers its sub-paths (`admin` → `/admin/inventory`). `*.bpf` matches one level
     (every Preview) but not `bpf` itself, hence both. The shop, checkout and Stripe's webhook
     stay public.

   - Policy: **Allow**, Include → Emails → `rudy@jamesconsulting.biz` (add the client's email
     for testing on `develop`, Natasha's for production).
   - Create, then copy the **Application Audience (AUD) Tag** from the application's settings.
3. Variables `CF_ACCESS_TEAM_DOMAIN` (`https://jamesconsulting.cloudflareaccess.com`) and
   `CF_ACCESS_AUD` (the AUD tag; comma-separate several apps):
   - **Previews:** already set in `wrangler.jsonc` → `previews.vars`. Dashboard variables on a
     Preview don't survive its next build (each `wrangler preview` resets vars to that block;
     only secrets persist), so change them there if the Access app is ever recreated.
   - **Dev Worker itself (`develop`) and production:** set them in the dashboard (Settings →
     Variables and secrets). `keep_vars: true` in `wrangler.jsonc` keeps them across deploys.
4. Key permissions: the Inventory page needs **Prices: Write** and **Products: Read** on the
   restricted key (Prices: Write is the same one the webhook needs).

Production later: Natasha's live domain gets its own Access application (`<domain>/admin`,
`<domain>/api/admin`), its AUD in the production Worker's variables, and her email in the
policy.

Local `bun run dev`: there's no Access in front of it, so set `ADMIN_LOCAL_BYPASS=1` in
`.env.local` to use the admin as `local-dev@localhost`. The bypass only works when the host is
`localhost`/`127.0.0.1`, never on a deployed Worker.

### Testing milestone 2

1. Private/incognito window → `https://<preview>/admin` → Cloudflare's sign-in page, not the
   admin. `https://<preview>/api/admin/inventory` → also blocked.
2. Sign in with the emailed code → Inventory lists the tee sizes, shaker and bands with
   status badges (bands/shaker show their current counts).
3. Set the shaker to `5`, Save → toast; `bash scripts/stock.sh list` shows 5; the shop allows
   at most 5 at checkout.
4. Set Tee XL to `0` → "Sold out" badge, shop shows XL sold out. Set it to `3` → "Low",
   buyable again.
5. **Stop tracking** on a size → "Not tracked", unlimited in the shop.
6. **Sign out** (top right) → `/admin` asks you to sign in again.

## Done after milestone 2: colors and product pages

- Colors: products sharing metadata `style` are one item (`color`, `color_hex`); the shop
  shows one card with color swatches, labels everywhere include the color.
- Inventory is now a list with one row per item (sizes per color at a glance, status) and a
  details page per item (`/admin/inventory/<style or product id>`) with every color's sizes,
  "Set all sizes to", and one Save for the page.

Test: `/shop` shows one BPF Training Tee card with White and Black swatches; switching color
changes the sizes and sold-out states; adding Black M puts "BPF Training Tee – Black (M)" in the
cart. In the admin, the tee is one row; its page has both colors; "Set all sizes to" + Save
updates them.

## Milestone 3a (done): products in the admin

- **New product** (Inventory → New product): name, description, type (sets the tax code),
  one size or sizes (S–XXL quick picks plus custom), a price for every size or per size,
  optional stock per size, optional photo link, and "Show in the shop now" (off by default).
- On an item's page: **Details** (name, description, show/hide in the shop; applies to every
  color), **change a size's price** (pencil; creates the new Stripe price, moves stock and
  lookup key, archives the old one, moves the default price first), **retire a size** (bin;
  never the last one), **Add size**, and a **photo link** per color.
- Hidden products (metadata `shop` = `false`) stay in the admin with a "Hidden" badge.
- Stock is one number per size (how many are left); the old Stockly total is no longer
  saved, and Stockly should be uninstalled (with both, sales would count twice).
- API: `POST /api/admin/catalog` (one validated action per request), same Access + JWT check.
- Key permission needed: **Products: Write**.

Test (Preview): create a product with sizes, hidden → not in the shop; show it → appears;
change a size's price → shop and checkout charge the new price; add and retire a size; set a
photo link → shop card shows it.

## Milestone 3b (done): colors and archiving in the admin

- **Add another color** (item page): copies name, description, tax code, sizes and prices into
  a new color product with the same `style`; the new color's stock starts at **0** (sold out)
  until it's set. On a product without colors it also asks for the current color, then turns
  it into an item (style slug from the name, made unique).
- **Edit color** (pencil next to a color): rename and pick a swatch; duplicates are refused.
- **Move to**: put a color into another item (it takes that item's name and description) or
  split it off as its own product.
- **Archive this color** / **Archive product** (whole item), with confirmations. Archived
  products leave the shop and the admin; past orders keep working.

Test (Preview): on the shaker, Add another color → name the current one and the new one →
page shows both, the shop card shows two swatches with the new one sold out → set its stock →
buyable. Rename a color and change its swatch → shop updates. Move a color to its own product
→ two cards in the shop. Archive a color, then a product.

## Open setup from earlier work (not blocking milestone 1)

- Webhook endpoint for the Preview: `WEBHOOK_URL=https://<preview-name>.bpf.jamesconsulting.biz/api/stripe/webhook WORKER_NAME=beyond-fitness-refresh-dev PREVIEW=1 PREVIEW_NAME=feature/storefront-ui bash scripts/stripe-setup.sh`.
- **Prices: Write** on the restricted key (webhook stock deduction).
- Email Routing for `bpf.jamesconsulting.biz`, verified alert address, `STOCK_ALERT_TO` (see `docs/stripe-setup.md`).

## Milestone 4 (done): photo uploads

- Each color's photo row: **Upload / Replace photo**, drag-and-drop, **Remove**, or **Use a
  link**. The New product form uploads too (before the product exists; the link is attached
  on create).
- The browser shrinks photos first (longest side 1600 px, JPEG 85%; PNGs with transparency stay
  PNG), so phone pictures upload as a few hundred KB.
- `POST /api/admin/photo` (multipart): Access + JWT check and same-origin, ≤ 5 MB, type checked
  from the file's bytes (JPEG / PNG / WebP only), stored in Stripe (Files API, purpose
  `product_image`, with a public File Link) and set as the product's image.
- Key permissions needed: **Files: Write** and **File Links: Write**.

Test (Preview): upload a phone photo on a product → it shows in the admin and, within a
minute, on the shop card and on Stripe Checkout. Replace it, remove it, try a PDF (refused).
Create a new product with a photo.

## Milestone 5 (done): orders

- **Orders** tab (`/admin/orders`): paid orders (completed, paid Checkout Sessions), newest first,
  with **To ship** / **Shipped** / **All**, search by name, email or order number, and Load more.
  Fully refunded orders only show under All.
- Order page: ship-to address with **Copy address**, customer email and phone, items with color
  and size, totals, refunds, and a link to the payment in Stripe.
- **Mark shipped**: carrier (USPS, UPS, FedEx, Other) and an optional tracking number (linked to
  the carrier's tracking page). **Undo** puts it back in To ship. Stored on the PaymentIntent's
  metadata: `fulfillment_status=shipped`, `carrier`, `tracking_number`, `shipped_at`,
  `shipped_by`. The webhook never moves a shipped order back to ready to ship.
- New product form: **Add colors** creates the item in several colors at once, each with its
  own photo and stock; prices are shared. Add color on a product page also takes a photo.
- Accessibility pass: chips are toggle buttons (`aria-pressed`), field hints and errors are
  linked to their inputs, loading and errors are announced, new-tab links say so, photo buttons
  name the color, and focus moves to the result after marking shipped.

Test (Preview):

1. Buy something with card 4242 4242 4242 4242. It shows under **To ship**.
2. Open it: check the address, items and totals; **Copy address**.
3. **Mark shipped** with USPS and a tracking number. It moves to **Shipped** and the tracking
   number links to USPS. **Undo** moves it back.
4. Refund it in Stripe. It shows **Refunded** under All only.
5. New product: add sizes M and L, **Add colors** Black and Red with photos and stock, create.
   The product page shows both colors with their stock; the shop shows the swatches.

## Shopify import

- **Import from Shopify** (Inventory, then Import from Shopify, `/admin/inventory/import`)
  creates shop products from a Shopify product export: names, descriptions, colors, sizes,
  prices, stock and photos.
- Export in Shopify (the file, up to 10 MB, is read in the browser and never uploaded):
  1. Open **Products**.
  2. Select **Export**.
  3. Choose **All products** and a CSV format.
  4. Select **Export products**.
- The review list shows every item before anything is created. Draft and archived Shopify
  products start unticked, each item's type (clothing or other goods) can be changed, and new
  items are hidden from the shop unless **Show in the shop right away** is ticked.
- How Shopify options map:
  - The **Color** option becomes the item's colors (one Stripe product per color, as usual).
  - The **Size** option (or the only other option) becomes the sizes, each with its own price
    and stock. Untracked stock, or "continue selling when out of stock", stays unlimited.
  - Any other option, such as Fabric or Type, splits into separate items named
    "Title (Value)", for example "BPF Logo Hoods (Zip-Up)".
  - Each color's photo is its variant photo (the photo set on that color in Shopify), or the
    product's main photo when it has none.
- Not imported (listed under **Can't be imported**, each with its reason): gift cards, products
  with two color options, and products over a shop limit, such as more than 12 colors or sizes,
  or a price outside $0.50 to $10,000.
- Each item is tagged in Stripe metadata (`import_key` = `shopify:<handle>:<option values>`,
  where the handle is the product's URL name in Shopify). Importing the same file again skips
  finished items and adds any colors an earlier run didn't finish. Colors are matched by the
  name Shopify gave them (stored as `import_color`), so a color renamed or archived since the
  import stays as it is. **Add color** copies the tag to the new color.
- Photos are downloaded from Shopify's image server (`cdn.shopify.com` only), shrunk like any
  other photo, and stored in Stripe through `POST /api/admin/photo`. A photo that fails is
  noted on the result and the item is still created.
- The browser sends one request per color (`createProduct` with `importKey`, then `addColor`
  with each color's own sizes), which keeps each request under the Workers subrequest limit
  (Cloudflare's cap on outbound calls per request).
  A big store takes a few minutes and the page must stay open. **Stop after this item**
  finishes the current item; an expired sign-in stops the import too. Import the file again to
  finish.
- A product whose prices can't all be created is archived, here and in the New product and
  Add color forms, so no half-made product is left in the shop.
- Key permissions needed: the same as New product and photo uploads.

Test (Preview):

1. Export all products from Shopify and choose the file under Import from Shopify. Check the
   review list: the hoodies split into Hoodie and Zip-Up, and the tees into Cotton and Dri Fit.
2. Import two items. Each result says Created with its colors, and links to the item.
3. Open an imported item: colors, sizes, prices, stock and photos match Shopify, and it is
   hidden from the shop until shown.
4. Import the same file again with those two items ticked. Both say Skipped (already imported).
5. Start a full import, select **Stop after this item** during the second item, then import the
   file again: the finished items say Skipped and the rest are created.
