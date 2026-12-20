/**
 * Server-only Stripe client. Never import this from client code: it reads STRIPE_SECRET_KEY,
 * which is a Cloudflare Worker secret (never a VITE_* variable).
 */
import Stripe from "stripe";
import { readSecret } from "./env.server";
export { readSecret, readBinding } from "./env.server";

let client: Stripe | undefined;
let clientKey: string | undefined;

export function getStripe(): Stripe {
  const key = readSecret("STRIPE_SECRET_KEY");
  if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
  if (!client || clientKey !== key) {
    client = new Stripe(key, {
      httpClient: Stripe.createFetchHttpClient(),
      maxNetworkRetries: 1,
      appInfo: { name: "beyond-fitness-refresh" },
    });
    clientKey = key;
  }
  return client;
}

/** True for Stripe's "No such price/session" errors. */
export function isMissingResource(error: unknown) {
  const e = error as { code?: unknown; statusCode?: unknown } | null;
  return (
    typeof e === "object" && e !== null && (e.code === "resource_missing" || e.statusCode === 404)
  );
}
