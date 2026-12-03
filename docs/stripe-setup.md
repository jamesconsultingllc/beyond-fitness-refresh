# Stripe checkout: setup and reproduction

How the storefront's Stripe Checkout is wired, and every step needed to reproduce the Stripe
side from scratch (by a person or an agent).

## How it works

- **Catalog (Stripe is the back end)**: the shop reads products from Stripe at runtime
  (`src/lib/catalog.server.ts`, cached ~60 s per Worker isolate; see
  [Managing products](#managing-products)). A Product is listed when it's active and has
  metadata `shop: "true"`; its one-time USD Prices are the options (sizes from Price metadata
  `variant` or the nickname). Nothing about products lives in the repo any more.
- **Checkout**: the cart calls `startCheckout(lines)` (`src/lib/checkout.ts`), a TanStack Start
  server function that runs only in the Cloudflare Worker (`src/lib/checkout.server.ts`):
  1. Validates the lines (`parseCheckoutLines` in `src/lib/checkout-core.ts`): 1–20 lines,
     quantity 1–10, Price ID must belong to a product listed in the shop (allowlist built
     from Stripe, never from the browser).
  2. Retrieves each Price (with its Product) fresh from Stripe and checks availability
     (`assertAvailable`): an inactive Price/Product or stock of 0 → "Sorry, _Item (Size)_ is
     sold out"; a quantity above what's left → "Sorry, only 4 of _Item_ left". Stock is Price
     metadata `st_remaining_stock_quantity`; Prices without it are not limited. Best effort:
     two shoppers can both pass before the webhook deducts after payment (Level 2 would
     reserve).
  3. Creates a Checkout Session: `mode: payment`, US shipping address, the shipping rates in
     `checkoutConfig.shippingRateIds`, `automatic_tax`, expires in 30 min (+1 min skew
     buffer), success/cancel URLs built from the request's origin.
- **Confirmation**: `/checkout/success?session_id=…` calls `getOrderSummary(id)`, which reads
  the session plus its line items and maps them (`mapSessionToSummary`) to city/state only:
  no street address, because the session ID sits in the URL. Shipping details come from
  `collected_information.shipping_details` (API 2025-03-31.basil and later).
- **Webhook** (`POST /api/stripe/webhook`, `src/routes/api/stripe/webhook.ts` →
  `src/lib/stripe-webhook.server.ts`): verifies the `Stripe-Signature` header against the raw
  body with `STRIPE_WEBHOOK_SECRET`, then records the order's state on its **PaymentIntent
  metadata** `fulfillment_status` (plus `checkout_session`):

  | Event                                      | Condition                 | `fulfillment_status` |
  | ------------------------------------------ | ------------------------- | -------------------- |
  | `checkout.session.completed`               | `payment_status` ≠ unpaid | `ready_to_ship`      |
  | `checkout.session.completed`               | `payment_status` = unpaid | `awaiting_payment`   |
  | `checkout.session.async_payment_succeeded` | n/a                       | `ready_to_ship`      |
  | `checkout.session.async_payment_failed`    | n/a                       | `payment_failed`     |

  It is idempotent (retries and repeats don't write again) and order-safe (`awaiting_payment`
  never overwrites a final status). Other events get `200` and are ignored. A bad or missing
  signature → `400`; a processing failure → `500` so Stripe retries. It logs one JSON line per
  order (IDs and amounts, no personal data). Orders with no PaymentIntent (100% discount) are
  only logged. To see orders to ship in the Dashboard: Payments → filter / search
  `metadata["fulfillment_status"]:"ready_to_ship"`. This is the authoritative "paid" signal; the
  success page is only a receipt view. Email or a database can hang off `recordFulfillment`
  later.

- **Errors**: only `CheckoutError` messages reach the browser; anything else is logged in the
  Worker and replaced with a generic message. `getOrderSummary` returns `null` on any failure.
- **Stripe SDK**: `stripe@23` with `Stripe.createFetchHttpClient()`. The SDK pins API version
  **2026-11-18.endive**; the account's own default version does not matter to the app.
- **Dev previews**: in `vite dev` only, `session_id=cs_test_sample`, `cs_test_processing` and
  `cs_test_unpaid` return sample data so each success-page state can be viewed without Stripe.

## Secrets

| Name                    | Where                                                   | Value                                                                              |
| ----------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `STRIPE_SECRET_KEY`     | Cloudflare Worker secret (never `VITE_*`, never in git) | Restricted key `rk_test_…` (recommended) or `sk_test_…`                            |
| `STRIPE_WEBHOOK_SECRET` | Cloudflare Worker secret                                | `whsec_…` signing secret of the webhook endpoint for that Worker's URL             |
| `STOCK_ALERT_TO`        | Cloudflare Worker variable or secret (kept out of git)  | Comma-separated verified email address(es) for stock alerts                        |
| `CF_ACCESS_TEAM_DOMAIN` | Worker/Preview variable                                 | `https://<team>.cloudflareaccess.com` (admin sign-in, see `docs/admin-roadmap.md`) |
| `CF_ACCESS_AUD`         | Worker/Preview variable                                 | AUD tag of the admin's Cloudflare Access application                               |
| `ADMIN_LOCAL_BYPASS`    | `.env.local` only                                       | `1` to use the admin on `localhost` without Access                                 |

The Worker reads them from the request env (`globalThis.__env__`, set by Nitro) or
`process.env` for local `vite dev`.

Restricted key permissions (Dashboard → Developers → API keys → Create restricted key):
**Checkout Sessions: Write** (also lists orders in the admin), **Prices: Write** (stock, prices), **Products: Write** (admin
product editing), **PaymentIntents: Write**, **Files: Write** and **File Links: Write** (photo
uploads)
(webhook fulfillment tags). Everything else: None.

```sh
# dev Worker (the develop branch)
npx wrangler secret put STRIPE_SECRET_KEY --name beyond-fitness-refresh-dev
# branch Previews do NOT inherit the Worker's secrets (see "Testing a branch Preview" below)
npx wrangler preview base-config secret put STRIPE_SECRET_KEY --worker-name beyond-fitness-refresh-dev
# production Worker, at launch, with the LIVE key
npx wrangler secret put STRIPE_SECRET_KEY --name beyond-fitness-refresh
```

For local `bun run dev`, put `STRIPE_SECRET_KEY=rk_test_…` (and `STRIPE_WEBHOOK_SECRET`, see
below) in `.env.local` (gitignored). Never commit them.

### Webhook endpoint

Each deployed URL that should receive events needs its own endpoint (and signing secret). The
script can create it and store the secret on the Worker in one go:

```sh
# persistent Worker (dev, or prod with LIVE=1)
WEBHOOK_URL=https://<dev host>/api/stripe/webhook WORKER_NAME=beyond-fitness-refresh-dev \
  bash scripts/stripe-setup.sh
# one branch Preview (run on that branch, or pass PREVIEW_NAME=<preview>)
WEBHOOK_URL=https://<preview host>/api/stripe/webhook WORKER_NAME=beyond-fitness-refresh-dev \
  PREVIEW=1 bash scripts/stripe-setup.sh
```

Re-running with an existing URL only re-syncs the event list (the secret is shown once, at
creation; to rotate it use Dashboard → Webhooks → Roll secret). Without `WORKER_NAME` it
prints the secret instead. Each endpoint URL has its own signing secret, so a Preview needs
its own endpoint. Endpoints are pinned to API version `2026-11-18.endive`; delete preview
endpoints when the branch is merged (Dashboard → Webhooks, or
`stripe webhook_endpoints delete we_…`).

### Testing a branch Preview

Workers Builds deploys every push to a non-`main` branch as a Preview of
`beyond-fitness-refresh-dev` (Cloudflare → Workers & Pages → the Worker → Preview dropdown,
or the build's PR comment, shows its URL). Previews **don't inherit** the Worker's secrets:

- Previews Base config: `npx wrangler preview base-config secret put <NAME> --worker-name
beyond-fitness-refresh-dev` applies to Previews created **afterwards** only.
- An existing Preview: `npx wrangler preview secret put <NAME> --worker-name
beyond-fitness-refresh-dev [--name <preview>]` (`--name` defaults to the current git branch).
  This redeploys that Preview.

So for a Preview that already exists, set `STRIPE_SECRET_KEY` with `preview secret put` (and
in the base config for future branches), then create its webhook endpoint with `PREVIEW=1`.

Local development: no endpoint needed. `stripe listen` forwards events and prints a
`whsec_…` for the session:

```sh
stripe listen --forward-to localhost:8080/api/stripe/webhook   # use your dev port
# put the printed whsec_… in .env.local as STRIPE_WEBHOOK_SECRET, restart `bun run dev`
stripe trigger checkout.session.completed
```

## Reproducing the Stripe objects (scripted)

`scripts/stripe-setup.sh` creates the products, prices, shipping rate, Stripe Tax head office
and Texas registration. It is idempotent: products are found by `metadata.site_id`, prices
by `lookup_key`, shipping rates by `metadata.site_id` + amount, the registration by state.
It pins `--stripe-version 2026-11-18.endive` (the sandbox's account default was 2013, which
breaks the Search API).

```sh
stripe login                      # once; pick the account / sandbox to use
bash scripts/stripe-setup.sh      # test mode (default)
LIVE=1 bash scripts/stripe-setup.sh   # live mode, at launch only (no starter products)
```

In test mode it seeds the three starter products (and marks existing ones `shop=true`,
`sort=n`); `SEED=0` skips them. Live runs skip them unless you pass `SEED=1`. After
that, products are managed in Stripe (see [Managing products](#managing-products)); the
script's `PRODUCTS` / `PRICES` arrays are only for seeding a new account. The only ID still
pasted into `src/lib/site.ts` is `checkoutConfig.shippingRateIds`.

What it creates (current sandbox values, James Consulting LLC sandbox `acct_1mMuLYESPKnWBqAwY7CO`):

| Object                                                                                              | Key                        | ID                                                                                                                                        |
| --------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Product BPF Training Tee (tax `txcd_30011000` clothing)                                             | `bpf-tee`                  | `prod_VgknEtfcLnDCtf`                                                                                                                     |
| Product BPF Shaker Bottle (tax `txcd_99999999` general goods)                                       | `bpf-shaker`               | `prod_VgkncRyFINNe39`                                                                                                                     |
| Product Resistance Band Set (tax `txcd_99999999`)                                                   | `resistance-bands`         | `prod_VgkntJivPrMCE1`                                                                                                                     |
| Price Tee S / M / L / XL, $25.00, tax-exclusive                                                     | `bpf-tee-s` … `bpf-tee-xl` | `price_0UfNHTLYESPKnWBq5DC5YZUV` / `price_0UfNHULYESPKnWBqFT0ijkTI` / `price_0UfNHVLYESPKnWBqQ3hXDHwt` / `price_0UfNHWLYESPKnWBqSJZ2vN0A` |
| Price Shaker, $15.00                                                                                | `bpf-shaker`               | `price_0UfNHXLYESPKnWBqgtbaPvQ5`                                                                                                          |
| Price Bands, $30.00                                                                                 | `resistance-bands`         | `price_0UfNHYLYESPKnWBqbG8lhhul`                                                                                                          |
| Shipping rate "Standard shipping" $8.00, 5–7 business days                                          | `standard`                 | `shr_0UfNHZLYESPKnWBq61yhMWVC`                                                                                                            |
| Tax settings: head office PO Box 382094, Duncanville TX 75138; defaults exclusive / `txcd_99999999` | n/a                        | status `active`                                                                                                                           |
| Tax registration US-TX state sales tax                                                              | n/a                        | `taxreg_0UfNHhLYESPKnWBqD196LwQm`                                                                                                         |

### Changing shipping later

Shipping-rate amounts can't be edited in Stripe. Add or change a row in `SHIPPING_RATES`
(use a new `site_id` or amount), re-run the script, put the new ID(s) in
`checkoutConfig.shippingRateIds`, and archive the old rate:
`stripe shipping_rates update shr_… -d active=false`.

## Manual steps (not scriptable)

1. **Stock alert email** (Cloudflare, one-time; see [Stock tracking](#stock-tracking-and-alerts)).
2. **Worker secrets**: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, see
   [Secrets](#secrets) and [Webhook endpoint](#webhook-endpoint).
3. **Production Worker build settings** (before merging `develop` into `main`):
   set the production build command to `BPF_DEPLOY_TARGET=production bun run build`
   and the deploy command to `bun run db:migrate && npx wrangler deploy` without `--name`. The build
   selects the production Worker and `bpf-content-prod` database together.
   Keep the default build command for `develop` and branch previews; both use
   `bpf-content-preview`. The Worker binding is `CONTENT_DB` in every environment.
   Prefix every deploy command, including the non-production branch deploy command, with
   `bun run db:migrate && ` so pending D1 migrations are applied to the build's database
   before the new code goes live. See [content-editor.md](content-editor.md#cloudflare-setup).

## Managing products

Products are created and edited in the **admin** (`/admin/inventory` → New product, and each
item's page: details, prices, sizes, colors, photo upload, archive). Photos are uploaded into
Stripe (Files API) and shrunk in the browser first. The Stripe Dashboard steps
below still work and explain the metadata the admin writes. Changes show in the shop within about a
minute.

**Add a product**

1. Product catalog → **Add product**: name, description, image (uploaded images are hosted by
   Stripe). Tax code: e.g. "Clothing" for apparel, "General – Tangible Goods" otherwise.
2. Price: **One-off**, USD, the amount, **Exclusive** of tax.
   - Sizes: add one price per size and set each price's **metadata** `variant` = `S`, `M`, …
     (or its _Price description / nickname_). Sizes sort S → XL automatically; metadata
     `sort` = `1`, `2`, … overrides the order.
3. On the **product**, add metadata `shop` = `true`. Without it the product stays hidden.
   Optional metadata `sort` = `1`, `2`, … orders products in the shop (lowest first).
4. Optional stock: `bash scripts/stock.sh set <lookup_key> <n>`, or price metadata
   `st_remaining_stock_quantity` (see [Stock tracking](#stock-tracking-and-alerts)).
   `stock.sh` finds prices by lookup key, so give new prices one (Price → Lookup key).

**Colors** (one shop card with color swatches): each color is its **own product** with its own
photos, sizes and stock. Give every color of an item the same product metadata:

| Metadata    | Example            | Meaning                                                                               |
| ----------- | ------------------ | ------------------------------------------------------------------------------------- |
| `style`     | `bpf-training-tee` | Groups the colors into one item (same value on each color; letters, numbers, dashes)  |
| `color`     | `White`            | The color's name, shown on the swatch and in the cart, order summary and stock alerts |
| `color_hex` | `#f4f1ea`          | Optional swatch color; without it the swatch shows the color name as text             |

Name every color product the item's name **without** the color (`BPF Training Tee`); the color
is added from `color`. Colors appear in the order they were created unless `sort` says
otherwise. The admin Inventory list shows the item as one row; its details page has every
color's sizes. (The admin's "Add another color", color editing and "Move to" write this metadata for you.) `scripts/stripe-setup.sh` seeds the tee in White and Black this way.

**Change** a name, description or photo: edit the product. **Change a price**: Stripe prices
can't be edited, so add a new price (same `variant` metadata) and archive the old one.
**Hide** a product: remove `shop=true` or archive the product. **Retire** a size: archive its
price. A price archived because it sold out (stock 0) stays listed as "sold out".

## Stock tracking and alerts

Stock is one number per size, **how many are left**: Stripe Price metadata
`st_remaining_stock_quantity` (the key name is left over from the Stockly app, kept so
existing data didn't need moving). A Price without it is unlimited. `inventoryConfig` in
`src/lib/site.ts` holds the settings. The old Stockly running total
(`st_total_stock_quantity`) is no longer used and is cleared whenever stock is written.

- **At checkout** `startCheckout` rejects sold-out items and quantities above what's left.
- **After payment** the webhook (`ready_to_ship`) deducts each line's quantity
  (`src/lib/inventory.ts`), archives a Price that reaches 0 (checkout then reports it sold
  out), flags the PaymentIntent `stock_deducted: true` so retries never deduct twice, and
  emails an alert when an item drops to `lowStockThreshold` (3) or sells out. Unpaid and
  failed payments never deduct. If a stock update fails the webhook returns 500 and Stripe
  retries; a failed alert email is only logged.
- **Restock / set stock**: `scripts/stock.sh` (Stripe CLI; `LIVE=1` for live mode):

  ```sh
  bash scripts/stock.sh list                      # stock for every price
  bash scripts/stock.sh set bpf-shaker 15         # 15 in stock; re-activates a sold-out size
  bash scripts/stock.sh untrack bpf-tee-m         # unlimited again
  ```

  The admin's Inventory pages are the everyday way; editing the metadata in the Dashboard
  also works but doesn't re-activate an archived price.

- **Stockly: uninstall it.** It deducts stock too (in the sandbox it took a long while), so
  with both running every sale would be counted twice. The app's webhook does the counting.
  Limits of this approach: two orders finishing in the same instant
  can both read the same count; refunds don't restock automatically (use the script).

### Alert email setup (Cloudflare Email Service, free)

Alerts go through the Worker's `STOCK_ALERT_EMAIL` `send_email` binding (declared in
`wrangler.jsonc` for the Worker and for Previews), from `inventoryConfig.alertFrom`
(`alerts@bpf.jamesconsulting.biz`), to the addresses in `STOCK_ALERT_TO`. Sending to
**verified destination addresses** is free on every plan. The sender must be on a domain in
this Cloudflare account; `beyondphysicalfitness.com` went back to GoDaddy DNS (2026-11-24), so
the dev setup uses the `bpf` subdomain of `jamesconsulting.biz`.

`jamesconsulting.biz` receives mail at Yandex (MX `mx.yandex.net`). **Don't** onboard the apex
to Email Routing: that replaces its MX and breaks that mailbox. Use the `bpf` subdomain:

1. Cloudflare → **Compute → Email Service → Email Routing** → `jamesconsulting.biz` →
   **Settings** → **Subdomains** → add `bpf`. (If Cloudflare insists on onboarding the apex
   first, stop: that would replace the Yandex MX. Alternative: onboard `bpf.jamesconsulting.biz`
   to **Email Sending** instead, which only adds records under the subdomain but needs the
   Workers Paid plan.)
2. **Email Routing → Destination Addresses** → add the alert recipient → they click the
   verification link. Testing: `rudy@jamesconsulting.biz`; production: Natasha.
3. Set `STOCK_ALERT_TO` on the Worker or Preview (a plain variable is fine; it isn't secret,
   it just stays out of git), e.g. Preview → Settings → Runtime variables and secrets.

For production on Natasha's own domain later, `alertFrom` changes to an address on whatever
domain production uses, set up the same way.

Without the binding or `STOCK_ALERT_TO`, stock still deducts and the alert is only logged
(`"msg":"stock alert (email not configured)"`).

## Verifying

Automated (`bun run test`): `src/test/checkout.test.ts` covers validation (allowlist, caps,
merging, sold out), session parameters, session-ID format, and the Session → OrderSummary
mapping (status rules, no street address, missing fields). `src/test/stripe-webhook.test.ts`
signs real payloads with the SDK and covers signature rejection (missing, wrong secret,
tampered body), event → status mapping, idempotency, out-of-order delivery and retry on
failure.

API smoke test with the CLI (the same params the app sends):

```sh
export MSYS_NO_PATHCONV=1   # Git Bash on Windows only
stripe checkout sessions create --stripe-version 2026-11-18.endive \
  -d mode=payment -d "line_items[0][price]=<tee M price>" -d "line_items[0][quantity]=1" \
  -d "shipping_address_collection[allowed_countries][0]=US" \
  -d "shipping_options[0][shipping_rate]=<shr_…>" -d "automatic_tax[enabled]=true" \
  -d "expires_at=$(( $(date +%s) + 31*60 ))" \
  -d "success_url=https://example.com/checkout/success?session_id={CHECKOUT_SESSION_ID}" \
  -d "cancel_url=https://example.com/checkout/cancel"
stripe checkout sessions expire <cs_test_…>   # clean up
```

On the dev preview (after the secret is set):

0. Catalog from Stripe: in the Dashboard, change the shaker's description, wait a minute and
   reload `/shop`: the new text shows. Remove the bands' `shop` metadata: they disappear
   (restore it after). Set `bash scripts/stock.sh set bpf-tee-xl 0` then archive that price:
   XL shows "sold out".
1. Add a tee (M) ×2 and a shaker to the cart → Checkout → you land on `checkout.stripe.com`
   showing $65.00, Standard shipping $8.00 and, once a Texas address is entered, TX sales tax.
2. Pay with `4242 4242 4242 4242`, any future date, any CVC, a TX address (e.g. Duncanville TX
   75116). You return to `/checkout/success?session_id=cs_test_…` showing "Thanks, <first
   name>!", the items, totals, and "Shipping to Duncanville, TX" (no street). The cart empties.
3. Start another checkout and click back / cancel → `/checkout/cancel`, cart still intact.
4. Archive a price (`stripe prices update <price_…> -d active=false`) → checkout with it shows
   "Sorry, BPF Training Tee (M) is sold out." Re-activate with `-d active=true`. Put more of a
   stock-tracked item in the cart than is left (e.g. 5 band sets with 4 left) →
   "Sorry, only 4 of Resistance Band Set left."
5. Try a bogus `/checkout/success?session_id=cs_test_nope` → generic "Thanks for your order!".
6. Async payment test: pay with a delayed method (for example US bank account test details)
   → the success page shows the "processing" state.
7. Stock: `bash scripts/stock.sh set bpf-shaker 5`, buy 3 shakers → `stock.sh list` shows
   `2 left`, the PaymentIntent has `stock_deducted: true`, and a "Low stock: BPF Shaker
   Bottle" email arrives. Buy the last 2 → price `ARCHIVED`, "Sold out" email, and checkout
   now says it's sold out. Restock with `stock.sh set bpf-shaker 5`.
8. Webhook: after step 2, Dashboard → Webhooks → the endpoint shows a `200` for
   `checkout.session.completed`, and the payment's PaymentIntent has metadata
   `fulfillment_status: ready_to_ship`. Quick CLI check:
   `stripe payment_intents retrieve <pi_…>` (look under `metadata`). Worker logs (Cloudflare →
   Workers → beyond-fitness-refresh-dev → Logs) show a `"msg":"stripe order"` line. Re-send the
   event from the Dashboard: still `200`, nothing changes.

## Still required before launch

- Webhook endpoint for the production URL (`WEBHOOK_URL=https://<prod host>/api/stripe/webhook
WORKER_NAME=beyond-fitness-refresh LIVE=1 bash scripts/stripe-setup.sh`).
- Decide how Natasha hears about new orders: Stripe's own Dashboard email notifications
  (Settings → Personal → Communication preferences → Successful payments) work with no code;
  a custom email would be added in `recordFulfillment`.
- Live-mode objects on the business's own Stripe account (`LIVE=1` run for shipping, tax and
  the webhook; products are added in the admin), the live shipping rate ID in `site.ts`, live `STRIPE_SECRET_KEY` on the production Worker, and a real Texas tax
  registration.
- Level 2 (only if needed): Cloudflare D1 stock table with reserve-on-session-create and
  release on `checkout.session.expired`.
