/** Browser-side helpers for the admin API (same-origin JSON; Access cookie goes along). */
import type { CatalogAction, ImportMatch } from "./admin-catalog-core";
import type { InventoryRow, StockUpdate } from "./admin-inventory-core";
import type { OrderAction, OrderDetail, OrderListItem, OrderView } from "./admin-orders-core";

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        ...(init?.body ? { "content-type": "application/json" } : {}),
      },
    });
  } catch {
    // An expired Access session redirects to the (cross-origin) login page, which fetch
    // reports as a network error.
    throw new AdminApiError("Your admin sign-in expired. Reload to sign in again.", 401);
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new AdminApiError(body.error ?? `Request failed (${res.status})`, res.status);
  return body as T;
}

export const fetchInventory = () =>
  call<{ user: string; rows: InventoryRow[] }>("/api/admin/inventory");

export const saveStock = (update: StockUpdate) =>
  call<{ row: InventoryRow }>("/api/admin/inventory", {
    method: "PUT",
    body: JSON.stringify(update),
  });

/** One admin product edit (see src/lib/admin-catalog-core.ts for the actions). */
export const catalogAction = (action: CatalogAction) =>
  call<{ key?: string; productIds?: string[]; ok?: true }>("/api/admin/catalog", {
    method: "POST",
    body: JSON.stringify(action),
  });

/** The item an earlier import created with this key, or null. */
export const findImport = async (importKey: string) =>
  (
    await call<{ found: ImportMatch | null }>("/api/admin/catalog", {
      method: "POST",
      body: JSON.stringify({ action: "findImport", importKey } satisfies CatalogAction),
    })
  ).found;

export const fetchOrders = (view: OrderView, cursor?: string) =>
  call<{ orders: OrderListItem[]; nextCursor: string | null }>(
    `/api/admin/orders?view=${view}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
  );

export const fetchOrder = (id: string) =>
  call<{ order: OrderDetail }>(`/api/admin/orders?id=${encodeURIComponent(id)}`);

export const orderAction = (action: OrderAction) =>
  call<{ order: OrderDetail }>("/api/admin/orders", {
    method: "POST",
    body: JSON.stringify(action),
  });

/** "$25" / "25.5" / "25.50" → 2550 cents; undefined when it isn't a dollar amount. */
export function parseDollars(text: string): number | undefined {
  const t = text.trim().replace(/^\$/, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(Number(t) * 100);
}

export const centsToInput = (cents: number) =>
  cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);

/**
 * Uploads a photo into Stripe; with a productId it also becomes that product's photo.
 * Multipart, so it doesn't go through `call` (the browser sets the boundary header).
 */
export async function uploadPhoto(photo: Blob, productId?: string): Promise<{ url: string }> {
  const form = new FormData();
  form.append("photo", photo, "photo");
  if (productId) form.append("productId", productId);
  let res: Response;
  try {
    res = await fetch("/api/admin/photo", {
      method: "POST",
      body: form,
      credentials: "same-origin",
    });
  } catch {
    throw new AdminApiError("Your admin sign-in expired. Reload to sign in again.", 401);
  }
  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !body.url) {
    throw new AdminApiError(body.error ?? `Upload failed (${res.status})`, res.status);
  }
  return { url: body.url };
}
