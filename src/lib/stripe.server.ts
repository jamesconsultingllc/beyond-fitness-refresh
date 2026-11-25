/**
 * Server-only Stripe client. Never import this from client code: it reads STRIPE_SECRET_KEY,
 * which is a Cloudflare Worker secret (never a VITE_* variable).
 */
import Stripe from "stripe";

declare global {
  // Set by Nitro's cloudflare-module handler on every request.
  var __env__: Record<string, unknown> | undefined;
}

export function readSecret(name: string): string | undefined {
  const fromWorker = globalThis.__env__?.[name];
  if (typeof fromWorker === "string" && fromWorker) return fromWorker;
  // Local `vite dev` (Node) and Workers with nodejs_compat populate process.env.
  const fromProcess = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return fromProcess || undefined;
}

/** A Worker binding (e.g. the send_email binding) from the request env, if configured. */
export function readBinding<T>(name: string): T | undefined {
  const value = globalThis.__env__?.[name];
  return value && typeof value === "object" ? (value as T) : undefined;
}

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
