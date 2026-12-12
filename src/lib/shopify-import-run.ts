/**
 * Browser-side: runs an import plan (./shopify-import-core.ts) through the admin API. Each
 * color is its own request (createProduct for the first, addColor for the rest), so no request
 * comes near the Worker's subrequest limit. Photos are downloaded from Shopify's CDN (it allows
 * cross-origin reads), shrunk like any upload and stored in Stripe via POST /api/admin/photo.
 * An item imported before is resumed: only its missing colors (matched by name) are added.
 */
import { AdminApiError, catalogAction, findImport, uploadPhoto } from "./admin-api";
import type { CatalogAction, ImportMatch } from "./admin-catalog-core";
import { PHOTO_MAX_SIZE, shrinkPhoto } from "./image-resize";
import {
  isShopifyImage,
  shopifyImageUrl,
  type ImportColor,
  type ImportItem,
} from "./shopify-import-core";

export type ImportResult = {
  name: string;
  status: "created" | "skipped" | "failed";
  /** The item's admin page key, when anything was created. */
  key?: string;
  message: string;
};

/**
 * `done` / `total` count colors (one request each); `item` is the 1-based position of the item
 * being imported among `items`.
 */
export type ImportProgress = {
  done: number;
  total: number;
  item: number;
  items: number;
  name: string;
  color: string | null;
};

export type ImportDeps = {
  catalogAction: (action: CatalogAction) => Promise<{ key?: string; productIds?: string[] }>;
  /** The item an earlier import created with this key, or null. */
  findImport: (importKey: string) => Promise<ImportMatch | null>;
  /** Copies a Shopify photo into Stripe and returns its public link. */
  copyPhoto: (shopifyUrl: string) => Promise<string>;
};

/** Downloads a Shopify CDN photo and uploads it into Stripe like a photo picked by hand. */
export async function copyShopifyPhoto(url: string): Promise<string> {
  if (!isShopifyImage(url)) throw new Error("Only photos on Shopify's image server are copied.");
  const res = await fetch(shopifyImageUrl(url, PHOTO_MAX_SIZE), {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { accept: "image/webp,image/png,image/jpeg" },
  });
  if (!res.ok) throw new Error(`Shopify returned ${res.status} for the photo.`);
  const blob = await res.blob();
  const file = new File([blob], "photo", { type: blob.type });
  return (await uploadPhoto(await shrinkPhoto(file))).url;
}

export const defaultImportDeps: ImportDeps = {
  catalogAction,
  findImport,
  copyPhoto: copyShopifyPhoto,
};

const errorText = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "Something went wrong.";
const signInExpired = (error: unknown) => error instanceof AdminApiError && error.status === 401;
const sameColor = (a: string | null, b: string) =>
  (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Imports the items one at a time, in order. New items are hidden unless `visible`. Stops early
 * when `signal` aborts (between items) or the admin sign-in expires.
 */
export async function runShopifyImport(
  items: readonly ImportItem[],
  options: { visible: boolean; onProgress?: (p: ImportProgress) => void; signal?: AbortSignal },
  deps: ImportDeps = defaultImportDeps,
): Promise<ImportResult[]> {
  const total = items.reduce((n, item) => n + item.colors.length, 0);
  let done = 0;
  let stopReason = null as string | null;
  let position = 0;
  const report = (name: string, color: string | null) =>
    options.onProgress?.({ done, total, item: position, items: items.length, name, color });

  // The same Shopify photo is often used by several items (e.g. Cotton and Dri-Fit tees).
  const copies = new Map<string, Promise<string | null>>();
  const copy = (url: string | null) => {
    if (!url) return Promise.resolve(null);
    let link = copies.get(url);
    if (!link) {
      link = deps.copyPhoto(url).catch((error: unknown) => {
        console.warn("Shopify import: photo copy failed", error);
        return null;
      });
      copies.set(url, link);
    }
    return link;
  };

  async function importItem(item: ImportItem): Promise<ImportResult> {
    const { name } = item;
    const [first] = item.colors;
    if (!first) return { name, status: "failed", message: "Nothing to import." };
    let missingPhotos = 0;
    const photoFor = async (c: ImportColor) => {
      const link = await copy(c.photo);
      if (c.photo && !link) missingPhotos++;
      return link;
    };

    report(name, first.color);
    let earlier: ImportMatch | null;
    let created: { key?: string; productIds?: string[] } = {};
    try {
      // Checked first so a re-run copies no photos for items that already exist.
      earlier = await deps.findImport(item.importKey);
      if (!earlier) {
        const imageUrl = await photoFor(first);
        created = await deps.catalogAction({
          action: "createProduct",
          name,
          description: item.description,
          taxCategory: item.taxCategory,
          visible: options.visible,
          importKey: item.importKey,
          imageUrl,
          sizes: first.sizes,
          ...(first.color === null
            ? {}
            : {
                colors: [
                  { color: first.color, colorHex: first.colorHex, imageUrl, sizes: first.sizes },
                ],
              }),
        });
      }
    } catch (error) {
      done += item.colors.length;
      if (error instanceof AdminApiError && error.status === 409) {
        return { name, status: "skipped", message: "Already imported." };
      }
      if (signInExpired(error)) stopReason = errorText(error);
      return { name, status: "failed", message: errorText(error) };
    }

    const key = earlier ? (earlier.key ?? undefined) : created.key;
    const link = key ? { key } : {};
    const sourceProductId = earlier
      ? earlier.colors.find((e) => e.active)?.productId
      : created.productIds?.[0];
    // Resuming: add only the colors an earlier run didn't create (archived ones count as created).
    const todo = earlier
      ? item.colors.filter(
          (c) => c.color !== null && !earlier!.colors.some((e) => sameColor(e.color, c.color!)),
        )
      : item.colors.slice(1);
    if (earlier && (!todo.length || !sourceProductId)) {
      done += item.colors.length;
      const archived = todo.length > 0;
      return {
        name,
        status: "skipped",
        ...link,
        message: archived ? "Already imported, then archived." : "Already imported.",
      };
    }
    done += item.colors.length - todo.length;

    for (const [i, c] of todo.entries()) {
      report(name, c.color);
      try {
        if (!sourceProductId) throw new Error("The new product's ID wasn't returned.");
        await deps.catalogAction({
          action: "addColor",
          sourceProductId,
          color: c.color!,
          colorHex: c.colorHex,
          sourceColor: null,
          sourceColorHex: null,
          imageUrl: await photoFor(c),
          sizes: c.sizes,
        });
        done++;
      } catch (error) {
        done += todo.length - i;
        if (signInExpired(error)) stopReason = errorText(error);
        const made = item.colors.length - (todo.length - i);
        return {
          name,
          status: "failed",
          ...link,
          message: `Created ${made} of ${item.colors.length} colors; ${c.color} failed (${errorText(error)}). Import the file again to add the rest.`,
        };
      }
    }
    const photos = missingPhotos
      ? ` ${missingPhotos} photo${missingPhotos === 1 ? "" : "s"} couldn't be copied; add ${missingPhotos === 1 ? "it" : "them"} on its page.`
      : "";
    if (earlier) {
      const names = todo.map((c) => c.color).join(", ");
      return {
        name,
        status: "created",
        ...link,
        message: `Added ${todo.length === 1 ? "the missing color" : "missing colors"} ${names} to the earlier import.${photos}`,
      };
    }
    const colors = item.colors.length > 1 ? ` with ${item.colors.length} colors` : "";
    return { name, status: "created", ...link, message: `Created${colors}.${photos}` };
  }

  const results: ImportResult[] = [];
  for (const [i, item] of items.entries()) {
    // Sign-in expired: every later request would fail the same way.
    const stop = stopReason ?? (options.signal?.aborted ? "Not imported (stopped)." : null);
    if (stop) {
      const status = stopReason ? ("failed" as const) : ("skipped" as const);
      results.push(...items.slice(i).map((x) => ({ name: x.name, status, message: stop })));
      break;
    }
    position = i + 1;
    results.push(await importItem(item));
  }
  done = total;
  // Fill the progress bar without naming an item that was never imported.
  report(items[position - 1]?.name ?? "", null);
  return results;
}
