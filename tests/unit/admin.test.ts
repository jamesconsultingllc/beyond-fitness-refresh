import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import {
  clearAccessKeyCache,
  requireAdmin,
  verifyAccessJwt,
  type AdminAuthConfig,
} from "../../apps/admin/src/lib/admin-auth.server";
import {
  buildInventoryRows,
  stockStatus,
  stockUpdateParams,
  type InventoryRow,
} from "../../apps/admin/src/lib/admin-inventory-core";
import {
  adminStripeErrorMessage,
  handleInventory,
} from "../../apps/admin/src/lib/admin-inventory.server";

// ---------------------------------------------------------------- Access JWT helpers
const TEAM = "https://bpf-test.cloudflareaccess.com";
const AUD = "aud_admin_app";
let privateKey: CryptoKey;
let publicJwk: JsonWebKey;
let otherKey: CryptoKey;

const b64url = (bytes: Uint8Array | string) =>
  btoa(typeof bytes === "string" ? bytes : String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

async function sign(claims: Record<string, unknown>, key = privateKey, kid = "kid1") {
  const h = b64url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const p = b64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(`${h}.${p}`),
  );
  return `${h}.${p}.${b64url(new Uint8Array(sig))}`;
}

const now = Math.floor(Date.now() / 1000);
const goodClaims = { iss: TEAM, aud: [AUD], email: "rudy@example.com", exp: now + 600, nbf: now };
const fetchCerts = vi.fn(async () => ({ keys: [{ ...publicJwk, kid: "kid1" }] }));
const config: AdminAuthConfig = { teamDomain: TEAM, audiences: [AUD], fetchCerts };

beforeAll(async () => {
  const params = {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  };
  const pair = (await crypto.subtle.generateKey(params, true, ["sign", "verify"])) as CryptoKeyPair;
  privateKey = pair.privateKey;
  publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  otherKey = ((await crypto.subtle.generateKey(params, true, ["sign", "verify"])) as CryptoKeyPair)
    .privateKey;
});

beforeEach(() => {
  clearAccessKeyCache();
  fetchCerts.mockClear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const verify = async (token: string) =>
  verifyAccessJwt(token, { teamDomain: TEAM, audiences: [AUD], fetchCerts });

describe("verifyAccessJwt", () => {
  it("accepts a valid token and returns the email", async () => {
    expect(await verify(await sign(goodClaims))).toEqual({ email: "rudy@example.com" });
    expect(fetchCerts).toHaveBeenCalledWith(`${TEAM}/cdn-cgi/access/certs`);
  });

  it.each([
    ["wrong issuer", { iss: "https://evil.cloudflareaccess.com" }, /issuer/],
    ["wrong audience", { aud: ["other_app"] }, /audience/],
    ["expired", { exp: now - 3600 }, /expired/],
    ["not yet valid", { nbf: now + 3600 }, /not yet valid/],
    ["no email", { email: undefined }, /email/],
  ])("rejects %s", async (_, over, reason) => {
    await expect(verify(await sign({ ...goodClaims, ...over }))).rejects.toThrow(reason);
  });

  it("rejects a token signed by another key or with an unknown key id", async () => {
    await expect(verify(await sign(goodClaims, otherKey))).rejects.toThrow(/signature/);
    await expect(verify(await sign(goodClaims, privateKey, "kid-unknown"))).rejects.toThrow(
      /unknown signing key/,
    );
  });

  it("rejects tampered claims and non-RS256 tokens", async () => {
    const [h, , s] = (await sign(goodClaims)).split(".");
    const forged = b64url(JSON.stringify({ ...goodClaims, email: "attacker@example.com" }));
    await expect(verify(`${h}.${forged}.${s}`)).rejects.toThrow(/signature/);
    const none = `${b64url(JSON.stringify({ alg: "none", kid: "kid1" }))}.${forged}.`;
    await expect(verify(none)).rejects.toThrow(/algorithm/);
    await expect(verify("not-a-jwt")).rejects.toThrow(/malformed/);
  });
});

describe("requireAdmin", () => {
  const req = (init: RequestInit & { url?: string } = {}) =>
    new Request(init.url ?? "https://shop.example.dev/api/admin/inventory", init);

  it("allows a verified Access header or cookie", async () => {
    const token = await sign(goodClaims);
    expect(
      await requireAdmin(req({ headers: { "cf-access-jwt-assertion": token } }), config),
    ).toEqual({
      email: "rudy@example.com",
    });
    expect(
      await requireAdmin(req({ headers: { cookie: `a=1; CF_Authorization=${token}` } }), config),
    ).toEqual({
      email: "rudy@example.com",
    });
  });

  it("returns 401 without a token and 403 with a bad one", async () => {
    expect(((await requireAdmin(req(), config)) as Response).status).toBe(401);
    const bad = await sign(goodClaims, otherKey);
    const res = await requireAdmin(req({ headers: { "cf-access-jwt-assertion": bad } }), config);
    expect((res as Response).status).toBe(403);
  });

  it("fails closed when Access isn't configured", async () => {
    const res = await requireAdmin(req(), { teamDomain: undefined, audiences: [] });
    expect((res as Response).status).toBe(500);
  });

  it("rejects cross-site and non-JSON writes before checking the token", async () => {
    const token = await sign(goodClaims);
    const headers = { "cf-access-jwt-assertion": token, "content-type": "application/json" };
    const cross = req({ method: "PUT", headers: { ...headers, origin: "https://evil.example" } });
    expect(((await requireAdmin(cross, config)) as Response).status).toBe(403);
    const form = req({
      method: "PUT",
      headers: { ...headers, origin: "https://shop.example.dev", "content-type": "text/plain" },
    });
    expect(((await requireAdmin(form, config)) as Response).status).toBe(415);
    const invalidType = req({
      method: "PUT",
      headers: {
        ...headers,
        origin: "https://shop.example.dev",
        "content-type": "application/jsonp",
      },
    });
    expect(((await requireAdmin(invalidType, config)) as Response).status).toBe(415);
    const ok = req({ method: "PUT", headers: { ...headers, origin: "https://shop.example.dev" } });
    expect(await requireAdmin(ok, config)).toEqual({ email: "rudy@example.com" });
  });

  it("only bypasses Access on localhost, and only when enabled", async () => {
    const local = { teamDomain: undefined, audiences: [], localBypass: true };
    expect(
      await requireAdmin(req({ url: "http://localhost:8080/api/admin/inventory" }), local),
    ).toEqual({
      email: "local-dev@localhost",
    });
    expect(((await requireAdmin(req(), local)) as Response).status).toBe(500);
  });
});

// ---------------------------------------------------------------- inventory rows
type Prod = Parameters<typeof buildInventoryRows>[0][number];
type Pr = Parameters<typeof buildInventoryRows>[1][number];
const prod = (id: string, over: Partial<Prod> = {}): Prod => ({
  id,
  active: true,
  name: id,
  metadata: { shop: "true" },
  ...over,
});
const pr = (id: string, product: string, over: Partial<Pr> = {}): Pr => ({
  id,
  active: true,
  product,
  unit_amount: 2500,
  currency: "usd",
  type: "one_time",
  nickname: null,
  metadata: {},
  ...over,
});

describe("buildInventoryRows", () => {
  it("lists shop prices with stock and status, sizes in order", () => {
    const rows = buildInventoryRows(
      [prod("prod_tee", { name: "Tee" }), prod("prod_other", { metadata: {} })],
      [
        pr("p_l", "prod_tee", { nickname: "L", metadata: { st_remaining_stock_quantity: "2" } }),
        pr("p_s", "prod_tee", {
          nickname: "S",
          metadata: { st_remaining_stock_quantity: "9", st_total_stock_quantity: "20" },
        }),
        pr("p_m", "prod_tee", { nickname: "M" }),
        pr("p_hidden", "prod_other"),
      ],
    );
    expect(rows.map((r) => [r.variant, r.inStock, r.status])).toEqual([
      ["S", 9, "available"],
      ["M", null, "untracked"],
      ["L", 2, "low"],
    ]);
  });

  it("keeps sold-out archived prices so they can be restocked, hides other archived ones", () => {
    const rows = buildInventoryRows(
      [prod("prod_x")],
      [
        pr("sold", "prod_x", {
          active: false,
          nickname: "S",
          metadata: { st_remaining_stock_quantity: "0" },
        }),
        pr("retired", "prod_x", { active: false, nickname: "M" }),
      ],
    );
    expect(rows.map((r) => [r.priceId, r.status])).toEqual([["sold", "sold_out"]]);
  });
});

describe("stock status and updates", () => {
  it("classifies stock against the threshold", () => {
    expect(stockStatus(null, 3)).toBe("untracked");
    expect(stockStatus(0, 3)).toBe("sold_out");
    expect(stockStatus(3, 3)).toBe("low");
    expect(stockStatus(4, 3)).toBe("available");
  });

  it("restocks (re-activating), archives at 0, keeps default prices active, untracks", () => {
    // Every write also clears the old Stockly running total.
    expect(stockUpdateParams({ priceId: "price_a", inStock: 15 }, {})).toEqual({
      metadata: { st_remaining_stock_quantity: "15", st_total_stock_quantity: "" },
      active: true,
    });
    expect(stockUpdateParams({ priceId: "price_a", inStock: 0 }, {})).toMatchObject({
      active: false,
    });
    expect(
      stockUpdateParams({ priceId: "price_a", inStock: 0 }, { isDefault: true }),
    ).not.toHaveProperty("active");
    expect(stockUpdateParams({ priceId: "price_a", inStock: null }, {})).toEqual({
      metadata: { st_remaining_stock_quantity: "", st_total_stock_quantity: "" },
      active: true,
    });
  });
});

// ---------------------------------------------------------------- API handler
describe("handleInventory", () => {
  let price: Stripe.Price;
  const product = {
    id: "prod_tee",
    active: true,
    name: "Tee",
    metadata: { shop: "true" },
    default_price: "price_other",
  } as unknown as Stripe.Product;
  const update = vi.fn(async (_id: string, params: Stripe.PriceUpdateParams) => {
    price = {
      ...price,
      active: params.active ?? price.active,
      metadata: { ...price.metadata, ...(params.metadata as Record<string, string>) },
    };
    return price;
  });
  const stripe = {
    products: { list: () => ({ autoPagingToArray: async () => [product] }) },
    prices: {
      list: () => ({ autoPagingToArray: async () => [price] }),
      retrieve: async () => ({ ...price, product }),
      update,
    },
  } as never;
  const auth = async () => ({ email: "rudy@example.com" });
  const put = (body: unknown) =>
    new Request("https://shop.example.dev/api/admin/inventory", {
      method: "PUT",
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    update.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    price = {
      id: "price_s",
      active: false,
      product: "prod_tee",
      unit_amount: 2500,
      currency: "usd",
      type: "one_time",
      nickname: "S",
      metadata: { st_remaining_stock_quantity: "0", st_total_stock_quantity: "10" },
    } as unknown as Stripe.Price;
  });

  it("refuses without admin auth", async () => {
    const denied = async () => new Response("no", { status: 401 });
    const res = await handleInventory(put({}), { stripe, auth: denied });
    expect(res.status).toBe(401);
    expect(update).not.toHaveBeenCalled();
  });

  it("lists rows for the signed-in admin", async () => {
    const res = await handleInventory(new Request("https://shop.example.dev/api/admin/inventory"), {
      stripe,
      auth,
    });
    const body = (await res.json()) as { user: string; rows: InventoryRow[] };
    expect(body.user).toBe("rudy@example.com");
    expect(body.rows.map((r) => [r.variant, r.status])).toEqual([["S", "sold_out"]]);
  });

  it("restocks a sold-out size and makes it buyable again", async () => {
    const res = await handleInventory(put({ priceId: "price_s", inStock: 6 }), { stripe, auth });
    const { row } = (await res.json()) as { row: InventoryRow };
    expect(row).toMatchObject({ inStock: 6, active: true, status: "available" });
  });

  it("validates input", async () => {
    for (const body of [{ priceId: "price_s", inStock: -1 }, { priceId: "nope", inStock: 1 }, {}]) {
      expect((await handleInventory(put(body), { stripe, auth })).status).toBe(400);
    }
    expect(update).not.toHaveBeenCalled();
  });
});

describe("adminStripeErrorMessage", () => {
  it("names missing key permissions and rejected keys; stays generic otherwise", () => {
    expect(
      adminStripeErrorMessage({
        type: "StripePermissionError",
        statusCode: 403,
        message: "Having the 'rak_price_write' permission would allow this request.",
      }),
    ).toMatch(/missing a permission.*Prices: Write.*rak_price_write/);
    expect(adminStripeErrorMessage({ type: "StripeAuthenticationError", statusCode: 401 })).toMatch(
      /key was rejected/,
    );
    expect(adminStripeErrorMessage(new Error("STRIPE_SECRET_KEY is not configured"))).toMatch(
      /no Stripe key/,
    );
    expect(adminStripeErrorMessage(new Error("socket hang up"))).toBe(
      "Stripe is unavailable right now. Try again in a moment.",
    );
  });
});
