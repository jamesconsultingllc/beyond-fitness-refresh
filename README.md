# Beyond Fitness Refresh

Beyond Physical Fitness uses its own accessible React storefront with Shopify
Storefront API for products, inventory availability and hosted checkout.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/756b6188-3033-4d24-9564-75d83d1e0b7c).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Use Node.js 22.19+ and Bun from the repository root.

```sh
git clone <this-repository-url>
cd <repository-name>
bun install --frozen-lockfile
bun run dev
```

`apps/public` serves the storefront at `http://localhost:8080`. `apps/admin`
serves the editor at `http://localhost:8081`. Run them individually with
`bun run dev:public` or `bun run dev:admin`. Each has its own TanStack routes,
server entry, Nitro configuration, `wrangler.jsonc`, and `.output/`.
`bun run build:public` and `bun run build:admin` build them independently;
`bun run build` builds both. Use `bun run typecheck` and `bun run test` at the root.

`bun run test:e2e` runs the Playwright tests in `e2e/` against the public app with
made-up products, so they need no Shopify token and reach no store. Install the
browser once with `bunx playwright install chromium`, or set `E2E_BROWSER_CHANNEL`
to `chrome` or `msedge` to use an installed one.

`packages/shared` holds site configuration and shared helpers, `packages/content`
holds the content model and storage code, and `packages/ui` contains the shared
renderer, styles and components. Only the admin deployment runs `migrations/`.

## Shopify headless storefront

The existing BPF product cards, color picker and cart use Shopify's Storefront
API. Products, variants, images, prices and availability come from the Headless
sales channel; Shopify admin owns inventory, orders and fulfillment.

1. In Shopify admin, add the **Headless** sales channel and create a storefront.
2. Publish the products you want to sell to that channel. Enable inventory
   tracking and leave **Continue selling when out of stock** off when overselling
   is not intended.
3. Copy the **public Storefront access token** into the server-only
   `SHOPIFY_STOREFRONT_ACCESS_TOKEN` setting. For local development, use an ignored
   `.env.local` file. Configure the setting separately for Cloudflare development,
   preview and production deployments. Do not use an Admin API or private
   Storefront token, and never prefix it with `VITE_`.
4. Set the normal server variable `SHOPIFY_STORE_DOMAIN` to the store's bare
   `myshopify.com` hostname (no `https://` or trailing slash). Pair each deployment's
   domain with that same store's public token:

   | Environment         | `SHOPIFY_STORE_DOMAIN`          | Storefront token          |
   | ------------------- | ------------------------------- | ------------------------- |
   | Production          | `ug26vv-6x.myshopify.com`       | Live store's public token |
   | Development preview | `bpf-development.myshopify.com` | Dev store's public token  |

   Use preview-specific settings; do not replace production credentials. A dev
   store's products and test orders are separate from the live store.
   `apps/public/nitro.config.ts` sets the dev domain for both the dev Worker's main deployment
   and its Previews. Only `BPF_DEPLOY_TARGET=production` selects the live store.
   See [Worker build settings](docs/content-editor.md#public-and-admin-workers).

5. Configure payments, shipping, taxes and customer accounts in Shopify, then
   test with Shopify's test payment mode before enabling real payments.

Public defaults live in `packages/shared/src/site.ts`: API domain `ug26vv-6x.myshopify.com`,
customer-facing domain `shop.beyondphysicalfitness.com`, Storefront API version
`2026-10`, and the US market. An unset `SHOPIFY_STORE_DOMAIN` preserves the live
defaults for existing deployments; an invalid setting fails explicitly. Other
stores use their selected `myshopify.com` domain for checkout, customer accounts
and Shopify admin. Only public configuration reaches the browser; tokens remain
server-side. Checkout rejects destinations belonging to a different store.

The full product and variant connections are paginated. Catalog reads are cached
for up to one minute per store/token pair; failures are shown explicitly.
The Shop page's **Search products** form searches Shopify directly on submission,
orders matches by relevance and keeps sold-out products visible. Search terms
are limited to 200 characters on both the client and server. **Clear search**
removes the search term but keeps the selected category. Search results never
replace the cart's full catalog.
The server caches up to 20 searches for one minute, isolated by store and token.
The product list and search results show 9 styles a page, counted after the
search and category filters. The page is in the URL (`page=2`, left out for page 1).
Loading, result counts, no matches and errors are shown and announced.

When the full catalog has at least two distinct Shopify product categories,
**Categories** appears beside the grid on desktop and above it on small screens.
Options come from Shopify's standard taxonomy, including sold-out products,
and stay available when a search narrows the results. **All products** includes
unassigned products. Product links and **Back to shop** preserve both filters.

Shopify's non-color options (such as Size and Type) have independent selectors.
Missing or sold-out combinations remain visible but cannot be added to the cart.
Shop cards show the selected variant's same-currency regular price struck through only
when it exceeds the actual price; cart prices and Shopify checkout charges are unchanged.
Color radios show Shopify's swatch color, else the color for that name in
`colorSwatches` (`packages/shared/src/site.ts`); other colors show their name, never a
photo. Color names stay available to assistive technology.
At checkout the server
accepts only published catalog variant IDs and quantities, creates a Shopify
cart, and checks Shopify's returned items and quantities before redirecting to
its hosted checkout. Partial carts, stock-adjustment warnings and unexpected
checkout destinations are rejected. Cart creation does not reserve inventory;
Shopify enforces availability again at checkout according to your inventory policy.
The browser cart remains available if the customer returns without purchasing;
this site does not claim payment success from a redirect.

The header's **My Account** link (on every page and in the mobile menu) uses
Shopify-hosted accounts, where customers sign in and see past orders. It is
hidden if the store domain is misconfigured. Enable customer
accounts in Shopify and use its **checkout and accounts editor** for BPF's logo,
colors and supported typography settings. Exact custom account layouts and
in-site customer authentication are not implemented.

The admin site's root opens the website-content editor; its **Shopify admin** link opens the
commerce backend. Old local product, inventory, photo-upload and order APIs
return an authenticated `410 Gone` response instead of writing to Stripe.
Historical Stripe order-summary pages and in-flight webhooks remain available
for purchases made before migration; keep their secrets while those are needed.
Do not use the old Stripe setup/stock scripts or product-import-to-Stripe branch
for the new Shopify storefront.

Live catalog and checkout verification require the Storefront token. Hosted
account sign-in and branding require Shopify's customer-account configuration
and a browser check.

## Contact email delivery

Contact forms POST to `/api/contact` instead of opening the visitor's email app.
The Worker sends through Cloudflare's `CONTACT_EMAIL` send-email binding to
verified destination addresses only. The visitor's address is the Reply-To,
never the sender or destination. Notifications include a charcoal-and-copper
HTML template matching the site and an equivalent plain-text alternative.

The sender in `contactConfig.from` (`packages/shared/src/site.ts`) uses the
`contact.beyondphysicalfitness.com` Cloudflare Email Service sending domain. Keep it
onboarded in the same Cloudflare account as the Worker. Verify each recipient in Cloudflare's destination-address
settings. `CONTACT_EMAIL_TO` is an optional server-only Worker variable containing
up to ten comma-separated verified addresses; it defaults to `site.email`.
The editable page's displayed email does not change delivery destinations.
Set the variable separately for development, branch previews and production;
previews do not inherit Worker variables. Use a test recipient for previews.
Keep configuration values out of browser-prefixed variables.

`apps/public/wrangler.jsonc` declares `CONTACT_EMAIL` and `CONTACT_RATE_LIMITER` for Workers
and previews. Deploy using the generated `apps/public/.output/server/wrangler.json` config.
The limiter allows approximately five attempts per minute per IP, per Cloudflare
location; it is abuse protection, not an exact global quota. Missing bindings,
invalid settings or send failures produce an explicit error, never a success
claim. Local `vite dev` without these bindings cannot send real email.

Cloudflare Turnstile protects the form. The browser renders the widget for the
`contact` action and sends its single-use token in the `cf-turnstile-response`
header. The Worker redeems the token with Turnstile's siteverify API before sending
and accepts only the `contact` action on the hostname that received the request.
A missing `TURNSTILE_SECRET`, a failed check or an unreachable siteverify blocks
the message. `turnstileSiteKey` in `packages/shared/src/site.ts` selects the public
sitekey: the production widget covers `www.beyondphysicalfitness.com`, and the dev
widget covers `dev.beyondphysicalfitness.com`, `bpf-c77.workers.dev` previews and
localhost. Each Worker holds its widget's secret as `TURNSTILE_SECRET`; branch
previews need it set separately. The editor preview never loads the widget.

Messages are validated and bounded on the server, user content is HTML-escaped,
and submission data and provider errors are excluded from diagnostics. The form
retains entered values on failure and announces pending, error and acceptance
states. Acceptance by Cloudflare does not prove inbox delivery; verify delivery
with a deployed form submission to a verified test recipient before launch.

## Client email template

All site emails share one design, `apps/public/src/lib/email-template.server.ts`. Use
`clientEmail()` (`apps/public/src/lib/client-email.server.ts`) for emails to clients. Nothing
calls it yet, and the `CONTACT_EMAIL` binding only delivers to verified addresses,
so automatic client emails first need a sending service that can reach anyone.

`docs/email-templates/client-email.html` is the same design with `[placeholders]`:

- **Gmail:** turn on Templates (Settings > Advanced). Open the file in a browser,
  select all, copy, paste into a new message, then save it as a template.
- **Mailing tool:** paste the file's HTML into the tool's custom-code option, and add
  the tool's unsubscribe link before sending marketing email.

Its images load from `emailConfig.imageOrigin`. The file is generated, so change the
design in code and run `bun run test -u` to update it.

## Legacy content

Public content from all six pages in the original site's sitemap is represented in
`packages/shared/src/site.ts`: Home, About, Testimonials, Gallery, Contact, and Equipment.
The testimonials retain all 14 videos and 20 complete written stories. Matching
names link to the same video and full quote in an overlay instead of expanding
the card. Written-only stories also open in an overlay, keeping both sections
compact without moving the surrounding page.
Videos and written testimonials each have a separate continuously gliding carousel
with pause, previous/next, swipe, and their own button that switches between
**Show all** and **Carousel view** to reveal that section's
complete grid. All 20 quotes appear in the written section, including the quote
also paired with its video. Automatic movement stops on
interaction and is off by default for reduced-motion preferences.
Gallery collections preserve the original order: The Results (15), The Community
(38), and The Trainers (16). Equipment has its own 10-image collection.
As on the original site, Equipment is hidden from navigation but remains
available at `/equipment`.
Legacy `/home-page`, `/about-us`, and `/contact-us` links redirect permanently to
their refreshed pages.

The About page includes the original YouTube video, The Baby Spot's Twitter/X
post (with readable text and a source link if the embed is blocked), full trainer
biographies, and the price-packages PDF. Every video opens in an overlay and
stops playing when it is closed. Each scripture remains on its original
page. Images and downloads continue to use the original GoDaddy CDN.
The large home-page workout banner and Herbalife image are intentionally omitted;
the existing training and nutrition buttons remain.

The old chat is GoDaddy Website Builder's native messaging form, configured for
email notifications, with no Re:amaze brand configured. Its builder scripts are
not a standalone embed. Chat is intentionally deferred; no replacement or
unsupported GoDaddy submission endpoint is installed.

## Accessibility

Shop colors and single-choice admin controls use the shared Radix radio group
for arrow-key navigation, a single Tab stop and visible keyboard focus.
Changing colors resets size and quantity without replacing the focused control.
Quick sizes are independent toggle buttons, not mutually exclusive radios.
New-product validation announces errors, associates them with the relevant fields
and focuses the first invalid field.

Gallery descriptions in `packages/shared/src/site.ts` are based on visual inspection of all
69 original photos. Review the actual image when updating its description; do not
infer identities or fitness outcomes from a filename.

Video embeds request captions by default. YouTube exposed English automatic
caption tracks for the About video and all 14 testimonial videos during the
November 2026 review. This does **not** establish their accuracy or completeness:
the owner still needs to review captions and provide corrected captions,
transcripts and audio descriptions where needed. Written testimonials are
separate stories, not verified video transcripts. External PDFs, social embeds,
linked services and third-party players need their own accessibility review;
the application tests do not certify those resources.

Run the keyboard, validation, gallery and media regression checks with
`bun run test tests/unit/accessibility-controls.test.tsx tests/admin/accessibility-controls.test.tsx tests/unit/site-content.test.tsx`.

## Visual content editor

The owner's guide and exact preview/production Cloudflare setup are in
[`docs/content-editor.md`](docs/content-editor.md). The editor uses the existing
Cloudflare Access sign-in, D1 `CONTENT_DB`, and private R2 `CONTENT_IMAGES`.
`node scripts/cloudflare-setup.ts <dev|production>` configures Access and Worker
secrets; Workers Builds changes require the explicit `--configure-builds` flag
after both apps are on the remote branch
([setup script](docs/content-editor.md#setup-script)).
No production migration or deployment is applied without owner approval.
