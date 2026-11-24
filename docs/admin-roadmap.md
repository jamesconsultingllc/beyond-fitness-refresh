# Shop admin roadmap

Stripe is the back end: products, prices, photos (Stripe-hosted files), stock (Price metadata) and orders all
live in Stripe; the site has no database. Each milestone is pushed to `feature/storefront-ui`
on its own and manually tested on the Preview before the next one starts.

| #   | Milestone                   | What ships                                                                                                                                                                                                                                    | Test on the Preview                                                                                                                                      |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Catalog from Stripe**     | Shop, cart and checkout read products from Stripe (`shop=true` products, cached ~60 s). Hardcoded products removed from `site.ts`. Products managed in the Stripe Dashboard.                                                                  | Edit a product in the Dashboard → shop updates within a minute; hide/show via `shop` metadata; sold-out size; full checkout still works.                 |
| 2   | **Admin shell + Inventory** | `/admin` behind **Cloudflare Access** (one-time email code / Google; Worker also verifies the Access JWT). Inventory page: every item and size, "In stock" editable, Available / Low / Sold out, Save writes to Stripe and restores sold-out. | Incognito can't reach `/admin` or `/api/admin/*`; signed in, change stock → `stock.sh list` and the shop agree; restock a sold-out size → buyable again. |
| 3   | **Products**                | Create / edit products in the admin: name, description, photo URL, sizes, prices, visible in shop, order. Price changes create a new Stripe price and archive the old one. Product **Archive**.                                               | Create a product with sizes in the admin → appears in the shop → buy it; change a price → new price charged, old one archived; hide → disappears.        |
| 4   | **Photo uploads**           | Upload product photos from the admin **into Stripe** (Files API, purpose `product_image`, plus a public File Link) and set them as the product image. No extra storage service; same as uploading in the Dashboard.                           | Upload a photo → shows in the shop and on Stripe Checkout.                                                                                               |
| 5   | **Orders**                  | Orders page: paid orders with items, ship-to address (admin only), `fulfillment_status`; **Mark shipped** (optional tracking number).                                                                                                         | Buy → order shows "Ready to ship" → mark shipped → status updates in Stripe metadata.                                                                    |

## Before milestone 2 (your setup)

- Cloudflare **Zero Trust** (free, up to 50 users): create a team, then an **Access application**
  (self-hosted) for the Preview hostname with paths `/admin*` and `/api/admin*`, policy: allow
  your email (and Natasha's later), login method One-time PIN (or Google).
- Note the team domain (`<team>.cloudflareaccess.com`) and the application's **AUD tag**; they
  become Worker variables `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD`.
- Stripe key permissions grow with the admin: **Products: Write** (milestone 3).

## Open setup from earlier work (not blocking milestone 1)

- Webhook endpoint for the Preview (`WEBHOOK_URL=… PREVIEW=1 bash scripts/stripe-setup.sh`).
- **Prices: Write** on the restricted key (webhook stock deduction).
- Email Routing for `shop.beyondphysicalfitness.com`, verified alert address, `STOCK_ALERT_TO`.
