#!/usr/bin/env bash
# Creates (or finds) the Stripe objects the storefront needs: products, prices, the shipping
# rate, Stripe Tax settings and the Texas registration. Safe to re-run: every object is
# looked up first (products by metadata.site_id, prices by lookup_key, the shipping rate by
# metadata.site_id) and only created when missing.
#
# Usage:   scripts/stripe-setup.sh            # uses the Stripe CLI's current login
#          STRIPE_PROFILE=bpf scripts/stripe-setup.sh
#          WEBHOOK_URL=https://<host>/api/stripe/webhook WORKER_NAME=beyond-physical-fitness-dev \
#            scripts/stripe-setup.sh   # also create the webhook endpoint and store its signing
#                                      # secret as the Worker secret STRIPE_WEBHOOK_SECRET
#          ... PREVIEW=1 [PREVIEW_NAME=<preview>]  # store it on a Workers Preview instead
#                                      # (name defaults to the current git branch)
# Needs:   Stripe CLI (logged in: `stripe login`), node (for JSON parsing).
# Output:  the Price / Shipping Rate IDs to paste into packages/shared/src/site.ts.
#
# It only ever runs in TEST mode unless you pass LIVE=1 (then it adds --live to every call).
# Starter products: seeded in test mode; skipped with LIVE=1 unless you also pass SEED=1
# (a live shop gets its real products from the admin). SEED=0 skips them in test mode too.
# Docs: docs/stripe-setup.md
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows: don't rewrite /v1/... paths

STRIPE_ARGS=()
[[ -n "${STRIPE_PROFILE:-}" ]] && STRIPE_ARGS+=(--project-name "$STRIPE_PROFILE")
[[ "${LIVE:-}" == "1" ]] && STRIPE_ARGS+=(--live)

# Pin the API version the app's SDK uses (stripe@23): the account default may be years older.
STRIPE_VERSION="2026-11-18.endive"
s() { stripe "$@" "${STRIPE_ARGS[@]}" --stripe-version "$STRIPE_VERSION" 2>/dev/null; }
# json <expr>: evaluate a JS expression against stdin parsed as `d`; exits on a Stripe error.
json() {
  node -e "let t='';process.stdin.on('data',c=>t+=c).on('end',()=>{const d=JSON.parse(t||'{}');
    if(d.error){console.error('stripe error: '+d.error.message);process.exit(1)}
    const v=($1);if(v!==undefined&&v!==null)console.log(v)})"
}
fail() { echo "error: $*" >&2; exit 1; }

# ---------------------------------------------------------------- seed catalog
# The shop reads its catalog from Stripe (products with metadata shop=true). These rows seed
# a new account; afterwards manage products in the Stripe Dashboard / the admin.
# site_id|name|description|tax_code|sort|style|color|color_hex
# Colors of one item are separate products sharing `style` (one shop card with swatches);
# `name` is the item's name without the color. Leave style/color/color_hex empty otherwise.
PRODUCTS=(
  "bpf-tee|BPF Training Tee|Soft, breathable performance tee with the Beyond Physical Fitness logo.|txcd_30011000|1|bpf-training-tee|White|#f4f1ea"
  "bpf-tee-black|BPF Training Tee|Soft, breathable performance tee with the Beyond Physical Fitness logo.|txcd_30011000|1|bpf-training-tee|Black|#1c1c1c"
  "bpf-shaker|BPF Shaker Bottle|24 oz leak-proof shaker for protein and pre-workout on the go.|txcd_99999999|2|||"
  "resistance-bands|Resistance Band Set|Five-level band set for warm-ups, mobility and at-home strength work.|txcd_99999999|3|||"
)
# product site_id|lookup_key|unit_amount (cents)|variant label (optional)
PRICES=(
  "bpf-tee|bpf-tee-s|2500|S"
  "bpf-tee|bpf-tee-m|2500|M"
  "bpf-tee|bpf-tee-l|2500|L"
  "bpf-tee|bpf-tee-xl|2500|XL"
  "bpf-tee-black|bpf-tee-black-s|2500|S"
  "bpf-tee-black|bpf-tee-black-m|2500|M"
  "bpf-tee-black|bpf-tee-black-l|2500|L"
  "bpf-tee-black|bpf-tee-black-xl|2500|XL"
  "bpf-shaker|bpf-shaker|1500|"
  "resistance-bands|resistance-bands|3000|"
)
# site_id|display_name|amount (cents)|min business days|max business days
SHIPPING_RATES=(
  "standard|Standard shipping|800|5|7"
)
HEAD_OFFICE=(line1="PO Box 382094" city="Duncanville" state="TX" postal_code="75138" country="US")
TAX_STATE="TX"

# ---------------------------------------------------------------- preflight
command -v stripe >/dev/null || fail "Stripe CLI not found (https://docs.stripe.com/stripe-cli)"
command -v node >/dev/null || fail "node not found"
who=$(stripe whoami --format json ${STRIPE_PROFILE:+--project-name "$STRIPE_PROFILE"} 2>/dev/null) || fail "run 'stripe login' first"
echo "Account: $(echo "$who" | json 'd.display_name + " (" + d.account_id + ", " + d.mode + ")"')"

# Live runs don't seed unless asked: the starter products would show up in the real shop.
if [[ "${LIVE:-}" == "1" ]]; then SEED="${SEED:-0}"; else SEED="${SEED:-1}"; fi
if [[ "$SEED" != "1" ]]; then
  PRODUCTS=(); PRICES=()
  echo "Skipping starter products (SEED=1 to seed them)."
fi

# ---------------------------------------------------------------- products
declare -A PRODUCT_ID
for row in "${PRODUCTS[@]}"; do
  IFS='|' read -r sid name desc tax sort style color hex <<<"$row"
  # Empty values clear the key, so an item can be taken out of a style.
  meta=(-d "metadata[shop]=true" -d "metadata[sort]=$sort" -d "metadata[style]=$style"
    -d "metadata[color]=$color" -d "metadata[color_hex]=$hex")
  id=$(s products search --query "metadata['site_id']:'$sid'" | json 'd.data[0]?.id')
  if [[ -z "$id" ]]; then
    id=$(s products create --name "$name" -d "description=$desc" -d "tax_code=$tax" \
      -d "metadata[site_id]=$sid" "${meta[@]}" | json 'd.id')
    echo "created product $sid -> $id"
  else
    # Keep it listed in the shop (metadata only; name/description/photos are left as edited).
    s products update "$id" "${meta[@]}" | json 'd.id' >/dev/null
    echo "found   product $sid -> $id (shop=true, sort=$sort${color:+, $color})"
  fi
  [[ -n "$id" ]] || fail "could not create product $sid"
  PRODUCT_ID[$sid]=$id
done

# ---------------------------------------------------------------- prices
declare -A PRICE_ID
for row in "${PRICES[@]}"; do
  IFS='|' read -r sid key amount variant <<<"$row"
  # Archived prices count too (a sold-out price is archived): never create a duplicate.
  id=$(s prices list -d "lookup_keys[0]=$key" | json 'd.data[0]?.id')
  if [[ -z "$id" ]]; then
    extra=()
    [[ -n "$variant" ]] && extra+=(-d "nickname=$variant" -d "metadata[variant]=$variant")
    id=$(s prices create -d "product=${PRODUCT_ID[$sid]}" -d "unit_amount=$amount" -d currency=usd \
      -d tax_behavior=exclusive -d "lookup_key=$key" "${extra[@]}" | json 'd.id')
    echo "created price   $key -> $id"
  else
    echo "found   price   $key -> $id"
  fi
  [[ -n "$id" ]] || fail "could not create price $key"
  PRICE_ID[$key]=$id
done

# ---------------------------------------------------------------- shipping rates
SHIP_IDS=()
for row in "${SHIPPING_RATES[@]}"; do
  IFS='|' read -r sid label amount min max <<<"$row"
  id=$(s shipping_rates list -d active=true -d limit=100 |
    json "d.data.find(r => r.metadata?.site_id === '$sid' && r.fixed_amount?.amount === $amount)?.id")
  if [[ -z "$id" ]]; then
    id=$(s shipping_rates create -d "display_name=$label" -d type=fixed_amount \
      -d "fixed_amount[amount]=$amount" -d "fixed_amount[currency]=usd" \
      -d tax_behavior=exclusive -d tax_code=txcd_92010001 -d "metadata[site_id]=$sid" \
      -d "delivery_estimate[minimum][unit]=business_day" -d "delivery_estimate[minimum][value]=$min" \
      -d "delivery_estimate[maximum][unit]=business_day" -d "delivery_estimate[maximum][value]=$max" |
      json 'd.id')
    echo "created shipping $sid -> $id"
  else
    echo "found   shipping $sid -> $id"
  fi
  [[ -n "$id" ]] || fail "could not create shipping rate $sid"
  SHIP_IDS+=("$id")
done

# ---------------------------------------------------------------- Stripe Tax
tax_args=()
for kv in "${HEAD_OFFICE[@]}"; do tax_args+=(-d "head_office[address][${kv%%=*}]=${kv#*=}"); done
status=$(s post /v1/tax/settings "${tax_args[@]}" -d "defaults[tax_behavior]=exclusive" \
  -d "defaults[tax_code]=txcd_99999999" | json 'd.status')
echo "tax settings: $status"

reg=$(s get /v1/tax/registrations -d status=active -d limit=100 |
  json "d.data.find(r => r.country === 'US' && r.country_options?.us?.state === '$TAX_STATE')?.id")
if [[ -z "$reg" ]]; then
  reg=$(s post /v1/tax/registrations -d country=US -d "country_options[us][state]=$TAX_STATE" \
    -d "country_options[us][type]=state_sales_tax" -d active_from=now | json 'd.id')
  echo "created tax registration US-$TAX_STATE -> $reg"
else
  echo "found   tax registration US-$TAX_STATE -> $reg"
fi

# ---------------------------------------------------------------- webhook endpoint (optional)
# Events must match WEBHOOK_EVENTS in packages/shared/src/stripe-webhook.ts.
WEBHOOK_EVENTS=(checkout.session.completed checkout.session.async_payment_succeeded
  checkout.session.async_payment_failed)
if [[ -n "${WEBHOOK_URL:-}" ]]; then
  [[ "$WEBHOOK_URL" == https://*/api/stripe/webhook ]] ||
    fail "WEBHOOK_URL must look like https://<host>/api/stripe/webhook"
  ev_args=(); i=0
  for e in "${WEBHOOK_EVENTS[@]}"; do ev_args+=(-d "enabled_events[$i]=$e"); i=$((i + 1)); done
  wh=$(s webhook_endpoints list -d limit=100 | json "d.data.find(w => w.url === '$WEBHOOK_URL')?.id")
  if [[ -n "$wh" ]]; then
    s webhook_endpoints update "$wh" "${ev_args[@]}" -d disabled=false | json 'd.id' >/dev/null
    echo "found   webhook $WEBHOOK_URL -> $wh (events synced; signing secret unchanged)"
  else
    created=$(s webhook_endpoints create -d "url=$WEBHOOK_URL" -d "api_version=$STRIPE_VERSION"       -d "description=Beyond Fitness storefront" "${ev_args[@]}")
    wh=$(echo "$created" | json 'd.id')
    whsec=$(echo "$created" | json 'd.secret')
    echo "created webhook $WEBHOOK_URL -> $wh"
    # Stripe returns the signing secret only once, at creation.
    if [[ -n "${WORKER_NAME:-}" && "${PREVIEW:-}" == "1" ]]; then
      # Workers Previews don't inherit the Worker's secrets; set it on the Preview itself.
      printf '%s' "$whsec" | npx wrangler preview secret put STRIPE_WEBHOOK_SECRET \
        --worker-name "$WORKER_NAME" ${PREVIEW_NAME:+--name "$PREVIEW_NAME"}
      echo "stored STRIPE_WEBHOOK_SECRET on Preview ${PREVIEW_NAME:-<current branch>} of $WORKER_NAME"
    elif [[ -n "${WORKER_NAME:-}" ]]; then
      printf '%s' "$whsec" | npx wrangler secret put STRIPE_WEBHOOK_SECRET --name "$WORKER_NAME"
      echo "stored STRIPE_WEBHOOK_SECRET on Worker $WORKER_NAME"
    else
      echo "Signing secret (shown once; store it as STRIPE_WEBHOOK_SECRET on the Worker):"
      echo "  $whsec"
    fi
  fi
fi

# ---------------------------------------------------------------- summary
cat <<EOF

Products and prices are read from Stripe by the shop (no IDs to paste).
Shipping for packages/shared/src/site.ts:
  checkoutConfig.shippingRateIds: [$(printf '"%s", ' "${SHIP_IDS[@]}" | sed 's/, $//')]
Price IDs (for reference): $(for k in "${!PRICE_ID[@]}"; do printf '%s=%s ' "$k" "${PRICE_ID[$k]}"; done)
EOF
