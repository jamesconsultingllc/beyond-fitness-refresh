import { requireAdmin } from "./admin-auth.server";

/** Old commerce endpoints must not continue writing to the retired Stripe catalog. */
export async function handleRetiredCommerce(request: Request) {
  const user = await requireAdmin(request, undefined, ["application/json", "multipart/form-data"]);
  if (user instanceof Response) return user;
  return new Response(
    JSON.stringify({
      error: "Shop commerce has moved to Shopify admin. Manage products, stock and orders there.",
    }),
    {
      status: 410,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    },
  );
}
