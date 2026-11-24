# Shop admin roadmap

Stripe is the back end: products, prices, photos (Stripe-hosted files), stock (Price metadata) and orders all
live in Stripe; the site has no database. Each milestone is pushed to `feature/storefront-ui`
on its own and manually tested on the Preview before the next one starts.

| #    | Milestone                   | What ships                                                                                                                                                                                                                                    | Test on the Preview                                                                                                                                      |
| ---- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 ✅ | **Catalog from Stripe**     | Shop, cart and checkout read products from Stripe (`shop=true` products, cached ~60 s). Hardcoded products removed from `site.ts`. Products managed in the Stripe Dashboard.                                                                  | Edit a product in the Dashboard → shop updates within a minute; hide/show via `shop` metadata; sold-out size; full checkout still works.                 |
| 2 ✅ | **Admin shell + Inventory** | `/admin` behind **Cloudflare Access** (one-time email code / Google; Worker also verifies the Access JWT). Inventory page: every item and size, "In stock" editable, Available / Low / Sold out, Save writes to Stripe and restores sold-out. | Incognito can't reach `/admin` or `/api/admin/*`; signed in, change stock → `stock.sh list` and the shop agree; restock a sold-out size → buyable again. |
| 3    | **Products**                | Create / edit products in the admin: name, description, photo URL, sizes, prices, visible in shop, order. Price changes create a new Stripe price and archive the old one. Product **Archive**.                                               | Create a product with sizes in the admin → appears in the shop → buy it; change a price → new price charged, old one archived; hide → disappears.        |
| 4    | **Photo uploads**           | Upload product photos from the admin **into Stripe** (Files API, purpose `product_image`, plus a public File Link) and set them as the product image. No extra storage service; same as uploading in the Dashboard.                           | Upload a photo → shows in the shop and on Stripe Checkout.                                                                                               |
| 5    | **Orders**                  | Orders page: paid orders with items, ship-to address (admin only), `fulfillment_status`; **Mark shipped** (optional tracking number).                                                                                                         | Buy → order shows "Ready to ship" → mark shipped → status updates in Stripe metadata.                                                                    |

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

### Steps (Preview)

1. Cloudflare dashboard → **Zero Trust** (free plan, up to 50 users). First time: pick a team
   name; your team domain is `https://<team>.cloudflareaccess.com`.
2. **Settings → Authentication → Login methods**: keep **One-time PIN** (or add Google).
3. **Access → Applications → Add an application → Self-hosted**:
   - Name: `BPF shop admin (preview)`.
   - Destinations (public hostnames): the Preview host
     `feature-storefront-ui-beyond-fitness-refresh-dev.james-consulting-llc.workers.dev`, path
     `admin`, and the same host with path `api/admin`. (Paths match their sub-paths too.)
   - Policy: **Allow**, Include → Emails → `rudy@jamesconsulting.biz` (Natasha later).
   - Save, then copy the **Application Audience (AUD) Tag** from the application's settings.
   - If Cloudflare won't accept the `workers.dev` hostname for a self-hosted app, instead use
     the Worker's **Settings → Domains & Routes → Preview URLs → Enable Cloudflare Access**.
     That protects the whole Preview, so also add an Access application for path
     `api/stripe/webhook` with a **Bypass** (Everyone) policy, or Stripe's webhook calls get
     blocked. Copy that application's AUD tag.
4. On the `feature/storefront-ui` Preview → Settings → **Runtime variables and secrets**, add
   two plain variables:
   - `CF_ACCESS_TEAM_DOMAIN` = `https://<team>.cloudflareaccess.com`
   - `CF_ACCESS_AUD` = the AUD tag (comma-separate several if more than one app)
5. Key permissions: the Inventory page needs **Prices: Write** and **Products: Read** on the
   restricted key (Prices: Write is the same one the webhook needs).

Production later: a separate Access application for the live hostname (e.g.
`beyondphysicalfitness.com/admin`), its AUD in the production Worker's variables, and
Natasha's email in the policy.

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

## Coming in milestone 3

- Stripe key permission **Products: Write**.

## Open setup from earlier work (not blocking milestone 1)

- Webhook endpoint for the Preview (`WEBHOOK_URL=… PREVIEW=1 bash scripts/stripe-setup.sh`).
- **Prices: Write** on the restricted key (webhook stock deduction).
- Email Routing for `shop.beyondphysicalfitness.com`, verified alert address, `STOCK_ALERT_TO`.
