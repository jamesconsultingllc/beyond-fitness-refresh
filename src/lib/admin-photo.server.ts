/**
 * Server-only: admin photo upload (POST /api/admin/photo, multipart/form-data).
 * Stores the image in Stripe (Files API, purpose `product_image`, with a public File Link)
 * and, when a `productId` is given, sets it as that product's photo. Without a productId it
 * only returns the link (used by the New product form before the product exists).
 */
import type Stripe from "stripe";
import { isManagedProduct } from "./admin-catalog-core";
import { requireAdmin } from "./admin-auth.server";
import { adminStripeErrorMessage } from "./admin-inventory.server";
import { invalidateCatalog } from "./catalog.server";
import { getStripe, isMissingResource } from "./stripe.server";

/** Browsers shrink photos before uploading; this is the hard cap for what reaches Stripe. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export type PhotoStripe = {
  files: Pick<Stripe["files"], "create">;
  products: Pick<Stripe["products"], "retrieve" | "update">;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/** The image type from the file's first bytes (never trust the name or the browser's label). */
export function sniffImageType(
  bytes: Uint8Array,
): "image/jpeg" | "image/png" | "image/webp" | null {
  const b = (i: number) => bytes[i] ?? -1;
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "image/png";
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

const EXTENSION = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

export async function handlePhotoUpload(
  request: Request,
  deps: { stripe?: PhotoStripe; auth?: typeof requireAdmin } = {},
): Promise<Response> {
  const user = await (
    deps.auth ?? ((r: Request) => requireAdmin(r, undefined, ["multipart/form-data"]))
  )(request);
  if (user instanceof Response) return user;
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Reject oversized bodies before reading them (a little headroom for the form fields).
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_PHOTO_BYTES + 64 * 1024) {
    return json({ error: "That photo is too large (5 MB max)." }, 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Upload a photo file." }, 400);
  }
  const file = form.get("photo");
  const productId = form.get("productId");
  if (!(file instanceof File) || file.size === 0)
    return json({ error: "Upload a photo file." }, 400);
  if (file.size > MAX_PHOTO_BYTES)
    return json({ error: "That photo is too large (5 MB max)." }, 413);
  if (
    productId !== null &&
    (typeof productId !== "string" || !/^prod_[A-Za-z0-9]{1,100}$/.test(productId))
  ) {
    return json({ error: "Unknown product." }, 400);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return json({ error: "Use a JPG, PNG or WebP photo." }, 415);

  try {
    const stripe = deps.stripe ?? getStripe();
    if (productId) {
      let product: Stripe.Product;
      try {
        product = await stripe.products.retrieve(productId);
      } catch (error) {
        if (isMissingResource(error)) return json({ error: "That product no longer exists." }, 404);
        throw error;
      }
      if (!product.active || !isManagedProduct(product)) {
        return json({ error: "That product isn't managed by the shop admin." }, 404);
      }
    }

    const uploaded = await stripe.files.create({
      purpose: "product_image",
      file: { data: bytes, name: `photo.${EXTENSION[type]}`, type },
      file_link_data: { create: true },
    });
    const url = uploaded.links?.data[0]?.url;
    if (!url) throw new Error(`Stripe file ${uploaded.id} has no public link`);

    if (productId) {
      await stripe.products.update(productId, { images: [url] });
      invalidateCatalog();
    }
    console.log(
      JSON.stringify({
        msg: "admin photo upload",
        by: user.email,
        productId,
        file: uploaded.id,
        bytes: bytes.length,
      }),
    );
    return json({ url });
  } catch (error) {
    console.error("admin photo upload failed", error);
    return json({ error: adminStripeErrorMessage(error) }, 502);
  }
}
