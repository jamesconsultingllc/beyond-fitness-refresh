#!/usr/bin/env bash
# View and set shop stock. Stock (how many are left) lives on each Stripe Price's metadata
# `st_remaining_stock_quantity`, and the Stripe webhook deducts it after paid orders.
#
# Usage:
#   bash scripts/stock.sh list                         # every price with its stock
#   bash scripts/stock.sh set <lookup_key> <in stock>  # e.g. set bpf-shaker 15
#   bash scripts/stock.sh untrack <lookup_key>         # remove stock limits (unlimited)
#
# `set` also re-activates a price that was archived when it sold out (stock > 0), and clears
# the old Stockly running total. Lookup keys: `list` shows them.
# Uses the Stripe CLI's current login; LIVE=1 for live mode. Docs: docs/stripe-setup.md
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows: don't rewrite /v1/... paths

STRIPE_VERSION="2026-11-18.endive"
ARGS=(--stripe-version "$STRIPE_VERSION")
[[ "${LIVE:-}" == "1" ]] && ARGS+=(--live)
REMAINING=st_remaining_stock_quantity
LEGACY_TOTAL=st_total_stock_quantity # old Stockly field; cleared on every write

s() { stripe "$@" "${ARGS[@]}" 2>/dev/null; }
json() {
  node -e "let t='';process.stdin.on('data',c=>t+=c).on('end',()=>{const d=JSON.parse(t||'{}');
    if(d.error){console.error('stripe error: '+d.error.message);process.exit(1)}
    const v=($1);if(v!==undefined&&v!==null)console.log(v)})"
}
fail() { echo "error: $*" >&2; exit 1; }
usage() { sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 1; }

price_id() {
  local id
  id=$(s prices list -d "lookup_keys[0]=$1" -d limit=1 | json 'd.data[0]?.id')
  [[ -n "$id" ]] || fail "no price with lookup_key '$1' (run: bash scripts/stock.sh list)"
  echo "$id"
}

case "${1:-}" in
  list)
    s prices list -d limit=100 -d "expand[]=data.product" | json "
      d.data.map(p => [
        (p.lookup_key ?? '-').padEnd(20),
        (p.product?.name ?? '').padEnd(22),
        (p.nickname ?? '').padEnd(4),
        p.active ? 'active  ' : 'ARCHIVED',
        p.metadata['$REMAINING'] !== undefined
          ? p.metadata['$REMAINING'] + ' in stock'
          : 'not tracked',
        p.id,
      ].join('  ')).join('\n')"
    ;;
  set)
    [[ $# -ge 3 ]] || usage
    key=$2 remaining=$3
    [[ "$remaining" =~ ^[0-9]+$ ]] || fail "stock must be a whole number"
    id=$(price_id "$key")
    active_args=()
    ((remaining > 0)) && active_args=(-d active=true)
    s prices update "$id" -d "metadata[$REMAINING]=$remaining" -d "metadata[$LEGACY_TOTAL]=" \
      "${active_args[@]}" | json "d.lookup_key + ': ' + d.metadata['$REMAINING'] + ' in stock' +
        (d.active ? '' : ' (archived)')"
    ;;
  untrack)
    [[ $# -ge 2 ]] || usage
    id=$(price_id "$2")
    s prices update "$id" -d "metadata[$REMAINING]=" -d "metadata[$LEGACY_TOTAL]=" -d active=true |
      json "d.lookup_key + ': not tracked (unlimited), active'"
    ;;
  *) usage ;;
esac
