// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handlePhotoUpload, type PhotoStripe } from "../../apps/admin/src/lib/admin-photo.server";
import { sniffImageType } from "../../apps/admin/src/lib/photo-validation";
import { fitWithin } from "../../apps/admin/src/lib/image-resize";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = new Uint8Array([
  ...new TextEncoder().encode("RIFF"),
  0,
  0,
  0,
  0,
  ...new TextEncoder().encode("WEBPVP8 "),
]);
const GIF = new TextEncoder().encode("GIF89a....");

let products: Record<
  string,
  { id: string; active: boolean; metadata: Record<string, string>; images: string[] }
>;
const create = vi.fn(async (_p: unknown) => ({
  id: "file_1",
  links: { data: [{ url: "https://files.stripe.com/links/abc" }] },
}));
const stripe = {
  files: { create },
  products: {
    retrieve: vi.fn(async (id: string) => {
      const p = products[id];
      if (!p) throw Object.assign(new Error("No such product"), { code: "resource_missing" });
      return p;
    }),
    update: vi.fn(async (id: string, params: { images: string[] }) => {
      products[id]!.images = params.images;
      return products[id];
    }),
  },
} as unknown as PhotoStripe;
const auth = async () => ({ email: "rudy@example.com" });

function upload(bytes: Uint8Array<ArrayBuffer> | null, productId?: string, type = "image/jpeg") {
  const form = new FormData();
  if (bytes) form.append("photo", new File([bytes], "IMG_1234.HEIC", { type }));
  if (productId) form.append("productId", productId);
  return new Request("https://shop.example.dev/api/admin/photo", { method: "POST", body: form });
}

beforeEach(() => {
  products = {
    prod_tee: { id: "prod_tee", active: true, metadata: { shop: "true" }, images: [] },
    prod_other: { id: "prod_other", active: true, metadata: {}, images: [] },
  };
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sniffImageType", () => {
  it("recognizes JPEG, PNG and WebP by their bytes, nothing else", () => {
    expect(sniffImageType(JPEG)).toBe("image/jpeg");
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(sniffImageType(WEBP)).toBe("image/webp");
    expect(sniffImageType(GIF)).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("fitWithin", () => {
  it("scales the longest side down, never up", () => {
    expect(fitWithin(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});

describe("handlePhotoUpload", () => {
  it("stores the photo in Stripe with a public link and sets it on the product", async () => {
    const res = await handlePhotoUpload(upload(JPEG, "prod_tee"), { stripe, auth });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: "https://files.stripe.com/links/abc" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        purpose: "product_image",
        file_link_data: { create: true },
        file: expect.objectContaining({ name: "photo.jpg", type: "image/jpeg" }),
      }),
    );
    expect(products["prod_tee"]!.images).toEqual(["https://files.stripe.com/links/abc"]);
  });

  it("uploads without a product (new-product form) and only returns the link", async () => {
    const res = await handlePhotoUpload(upload(PNG), { stripe, auth });
    expect(await res.json()).toEqual({ url: "https://files.stripe.com/links/abc" });
    expect(stripe.products.update).not.toHaveBeenCalled();
  });

  it("rejects files that aren't JPEG, PNG or WebP, whatever they claim to be", async () => {
    const res = await handlePhotoUpload(upload(GIF, "prod_tee", "image/jpeg"), { stripe, auth });
    expect(res.status).toBe(415);
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects missing files, oversized files and bad product IDs", async () => {
    expect((await handlePhotoUpload(upload(null, "prod_tee"), { stripe, auth })).status).toBe(400);
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(JPEG);
    expect((await handlePhotoUpload(upload(big, "prod_tee"), { stripe, auth })).status).toBe(413);
    expect((await handlePhotoUpload(upload(JPEG, "../etc"), { stripe, auth })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("only touches products the admin manages", async () => {
    expect((await handlePhotoUpload(upload(JPEG, "prod_other"), { stripe, auth })).status).toBe(
      404,
    );
    expect((await handlePhotoUpload(upload(JPEG, "prod_gone"), { stripe, auth })).status).toBe(404);
    expect(create).not.toHaveBeenCalled();
  });

  it("requires admin sign-in", async () => {
    const res = await handlePhotoUpload(upload(JPEG, "prod_tee"), {
      stripe,
      auth: async () => new Response("no", { status: 401 }),
    });
    expect(res.status).toBe(401);
  });
});
