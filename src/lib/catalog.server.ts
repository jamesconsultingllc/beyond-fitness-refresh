/** Server-only catalog access. Stripe is retained solely for historical order handling. */
import type Stripe from "stripe";
import { buildCatalog, type Product } from "./catalog-core";
import { getStripe } from "./stripe.server";

/** How long a loaded catalog is reused. Dashboard edits show up within this window. */
const TTL_MS = 60_000;

let cached: { at: number; catalog: Product[] } | undefined;
let inflight: Promise<Product[]> | undefined;

async function fetchCatalog(stripe: Stripe): Promise<Product[]> {
  const [products, prices] = await Promise.all([
    stripe.products.list({ active: true, limit: 100 }).autoPagingToArray({ limit: 1000 }),
    // All prices, archived included: sold-out (stock 0, archived) options stay listed.
    stripe.prices.list({ limit: 100 }).autoPagingToArray({ limit: 1000 }),
  ]);
  return buildCatalog(products, prices);
}

/**
 * The current catalog. Serves the cached copy for up to a minute; if Stripe fails after that,
 * keeps serving the last good copy rather than emptying the shop.
 */
export async function getStripeCatalog({ fresh = false } = {}): Promise<Product[]> {
  if (!fresh && cached && Date.now() - cached.at < TTL_MS) return cached.catalog;
  inflight ??= fetchCatalog(getStripe())
    .then((catalog) => {
      cached = { at: Date.now(), catalog };
      return catalog;
    })
    .catch((error) => {
      if (cached) {
        console.error("catalog refresh failed; serving last good copy", error);
        return cached.catalog;
      }
      throw error;
    })
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}

/** Drops the cached catalog (after an admin edit) so the next read is fresh. */
export function invalidateCatalog() {
  cached = undefined;
}

export async function getCatalog({ fresh = false } = {}): Promise<Product[]> {
  const { getShopifyCatalog } = await import("./shopify.server");
  return getShopifyCatalog(undefined, { fresh });
}
