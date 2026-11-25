/** Browser-side helpers for the admin API (same-origin JSON; Access cookie goes along). */
import type { InventoryRow, StockUpdate } from "./admin-inventory-core";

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
