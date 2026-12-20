import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import {
  assertAvailable,
  buildSessionParams,
  CheckoutError,
  indexCatalog,
  isPurchasable,
  isSessionId,
  mapSessionToSummary,
  parseCheckoutLines,
  remainingStock,
  soldOutMessage,
} from "@bpf/shared/checkout-core";
import type { Product } from "@bpf/shared/catalog-core";

const catalog: Product[] = [
  {
    id: "tee",
    name: "Tee",
    description: "",
    price: 2500,
    variants: [
      { label: "M", priceId: "price_tee_m", price: 2500 },
      { label: "XL", priceId: "price_tee_xl", price: 2500, soldOut: true },
    ],
  },
  { id: "shaker", name: "Shaker", description: "", price: 1500, priceId: "price_shaker" },
];

const parse = (input: unknown) => parseCheckoutLines(input, catalog);

describe("parseCheckoutLines", () => {
  it("accepts catalog price IDs", () => {
    expect(parse([{ priceId: "price_tee_m", quantity: 2 }])).toEqual([
      { priceId: "price_tee_m", quantity: 2 },
    ]);
  });

  it.each([
    ["not an array", "nope"],
    ["empty cart", []],
    ["zero quantity", [{ priceId: "price_shaker", quantity: 0 }]],
    ["fractional quantity", [{ priceId: "price_shaker", quantity: 1.5 }]],
    ["quantity over 10", [{ priceId: "price_shaker", quantity: 11 }]],
    ["missing priceId", [{ quantity: 1 }]],
    [
      "more than 20 lines",
      Array.from({ length: 21 }, () => ({ priceId: "price_shaker", quantity: 1 })),
    ],
  ])("rejects %s", (_, input) => {
    expect(() => parse(input)).toThrow(CheckoutError);
  });

  it("rejects price IDs outside the catalog (never trusts client prices)", () => {
    expect(() => parse([{ priceId: "price_attacker", quantity: 1 }])).toThrow(
      /no longer available/,
    );
  });

  it("merges duplicate lines and enforces the per-item cap on the total", () => {
    expect(
      parse([
        { priceId: "price_shaker", quantity: 3 },
        { priceId: "price_shaker", quantity: 4 },
      ]),
    ).toEqual([{ priceId: "price_shaker", quantity: 7 }]);
    expect(() =>
      parse([
        { priceId: "price_shaker", quantity: 6 },
        { priceId: "price_shaker", quantity: 6 },
      ]),
    ).toThrow("You can order up to 10 of Shaker.");
  });

  it("leaves sold-out decisions to the fresh Stripe check, not the cached catalog", () => {
    // The catalog can be up to a minute old; assertAvailable re-reads Stripe at checkout.
    expect(parse([{ priceId: "price_tee_xl", quantity: 1 }])).toEqual([
      { priceId: "price_tee_xl", quantity: 1 },
    ]);
  });

  it("ignores extra fields such as a client-supplied price", () => {
    expect(parse([{ priceId: "price_shaker", quantity: 1, unitAmount: 1 }])).toEqual([
      { priceId: "price_shaker", quantity: 1 },
    ]);
  });
});

describe("soldOutMessage", () => {
  it("lists several items", () => {
    expect(soldOutMessage(["A", "B", "C"])).toMatch(/^Sorry, A, B and C are sold out\./);
  });
});

describe("isPurchasable", () => {
  const price = (active: boolean, product: unknown) => ({ active, product }) as Stripe.Price;
  it("requires an active price and product", () => {
    expect(isPurchasable(price(true, { active: true }))).toBe(true);
    expect(isPurchasable(price(false, { active: true }))).toBe(false);
    expect(isPurchasable(price(true, { active: false }))).toBe(false);
    expect(isPurchasable(price(true, { deleted: true }))).toBe(false);
    expect(isPurchasable(price(true, "prod_123"))).toBe(true);
    expect(isPurchasable(null)).toBe(false);
  });
});

describe("remainingStock", () => {
  const stock = (value?: string) =>
    remainingStock({ metadata: value === undefined ? {} : { st_remaining_stock_quantity: value } });
  it("reads the remaining quantity from price metadata", () => {
    expect(stock("4")).toBe(4);
    expect(stock(" 0 ")).toBe(0);
    expect(stock("-2")).toBe(0);
  });
  it("treats missing or unreadable values as untracked", () => {
    expect(stock()).toBeNull();
    expect(stock("")).toBeNull();
    expect(stock("lots")).toBeNull();
    expect(stock("4.5")).toBeNull();
    expect(remainingStock(null)).toBeNull();
  });
});

describe("assertAvailable", () => {
  const index = indexCatalog(catalog);
  const price = (remaining?: string, active = true) =>
    ({
      active,
      product: { active: true },
      metadata: remaining === undefined ? {} : { st_remaining_stock_quantity: remaining },
    }) as unknown as Stripe.Price;
  const check =
    (lines: { priceId: string; quantity: number }[], prices: (Stripe.Price | null)[]) => () =>
      assertAvailable(lines, prices, index);

  it("passes when stock covers the order or the price isn't tracked", () => {
    expect(check([{ priceId: "price_shaker", quantity: 4 }], [price("4")])).not.toThrow();
    expect(check([{ priceId: "price_tee_m", quantity: 9 }], [price()])).not.toThrow();
  });

  it("names items with too little stock left", () => {
    expect(
      check(
        [
          { priceId: "price_shaker", quantity: 5 },
          { priceId: "price_tee_m", quantity: 3 },
        ],
        [price("4"), price("2")],
      ),
    ).toThrow("Sorry, only 4 of Shaker and 2 of Tee (M) left. Please lower the quantity");
  });

  it("reports zero stock, archived and missing prices as sold out first", () => {
    expect(
      check(
        [
          { priceId: "price_shaker", quantity: 1 },
          { priceId: "price_tee_m", quantity: 5 },
        ],
        [price("0"), price("2")],
      ),
    ).toThrow("Sorry, Shaker is sold out.");
    expect(check([{ priceId: "price_shaker", quantity: 1 }], [price("9", false)])).toThrow(
      "Sorry, Shaker is sold out.",
    );
    expect(check([{ priceId: "price_shaker", quantity: 1 }], [null])).toThrow(CheckoutError);
  });
});

describe("buildSessionParams", () => {
  const now = Date.UTC(2026, 10, 24, 12, 0, 0);
  const params = buildSessionParams(
    [{ priceId: "price_shaker", quantity: 2 }],
    "https://preview.example.dev",
    { shippingRateIds: ["shr_1"], allowedCountries: ["US"], sessionTtlMinutes: 30 },
    now,
  );

  it("creates a payment session with shipping, tax and an expiry", () => {
    expect(params).toMatchObject({
      mode: "payment",
      line_items: [{ price: "price_shaker", quantity: 2 }],
      shipping_address_collection: { allowed_countries: ["US"] },
      shipping_options: [{ shipping_rate: "shr_1" }],
      automatic_tax: { enabled: true },
      success_url: "https://preview.example.dev/checkout/success?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: "https://preview.example.dev/checkout/cancel",
    });
    expect(params.expires_at).toBe(now / 1000 + 31 * 60);
    expect(params).not.toHaveProperty("payment_method_types");
  });
});

describe("isSessionId", () => {
  it("accepts only Checkout Session IDs", () => {
    expect(isSessionId("cs_test_a1B2c3")).toBe(true);
    expect(isSessionId("cs_live_a1B2c3")).toBe(true);
    expect(isSessionId("pi_123")).toBe(false);
    expect(isSessionId("cs_test_../../v1/customers")).toBe(false);
    expect(isSessionId(42)).toBe(false);
  });
});

const baseSession = {
  id: "cs_test_abc123",
  created: Date.UTC(2026, 10, 24, 15, 30) / 1000,
  status: "complete",
  payment_status: "paid",
  payment_intent: "pi_3QxyzABCDEFG1234",
  currency: "usd",
  amount_subtotal: 6500,
  amount_total: 7836,
  total_details: { amount_shipping: 800, amount_tax: 536, amount_discount: 0 },
  customer_details: { email: "jordan@example.com", name: "Jordan Smith" },
  collected_information: {
    shipping_details: {
      name: "Jordan Smith",
      address: {
        line1: "123 Main St",
        line2: null,
        city: "Duncanville",
        state: "TX",
        postal_code: "75116",
        country: "US",
      },
    },
  },
} as unknown as Stripe.Checkout.Session;

const lineItems = [
  { price: { id: "price_tee_m" }, description: "Tee", quantity: 2, amount_subtotal: 5000 },
  { price: { id: "price_other" }, description: "Gift card", quantity: 1, amount_subtotal: 1500 },
] as unknown as Stripe.LineItem[];

const session = (over: Record<string, unknown>) =>
  ({ ...baseSession, ...over }) as Stripe.Checkout.Session;

describe("mapSessionToSummary", () => {
  it("maps a paid session", () => {
    expect(mapSessionToSummary(baseSession, lineItems, catalog)).toEqual({
      status: "paid",
      orderRef: "DEFG1234",
      createdAt: "2026-11-24T15:30:00.000Z",
      email: "jordan@example.com",
      customerName: "Jordan Smith",
      shipTo: { name: "Jordan Smith", city: "Duncanville", state: "TX" },
      items: [
        { name: "Tee", variant: "M", quantity: 2, amountTotal: 5000 },
        { name: "Gift card", variant: null, quantity: 1, amountTotal: 1500 },
      ],
      subtotal: 6500,
      shipping: 800,
      tax: 536,
      discount: 0,
      total: 7836,
      currency: "usd",
    });
  });

  it("never exposes the street address", () => {
    const json = JSON.stringify(mapSessionToSummary(baseSession, lineItems, catalog));
    expect(json).not.toContain("Main St");
    expect(json).not.toContain("75116");
  });

  it("derives status from payment_status and status", () => {
    const status = (over: Record<string, unknown>) =>
      mapSessionToSummary(session(over), [], catalog).status;
    expect(status({ payment_status: "no_payment_required" })).toBe("paid");
    expect(status({ status: "complete", payment_status: "unpaid" })).toBe("processing");
    expect(status({ status: "open", payment_status: "unpaid" })).toBe("not_paid");
    expect(status({ status: "expired", payment_status: "unpaid" })).toBe("not_paid");
  });

  it("falls back to the session ID for the order ref and handles missing details", () => {
    const summary = mapSessionToSummary(
      session({
        payment_intent: null,
        customer_details: null,
        collected_information: null,
        total_details: null,
      }),
      [],
      catalog,
    );
    expect(summary.orderRef).toBe("T_ABC123");
    expect(summary.shipTo).toBeNull();
    expect(summary.customerName).toBeNull();
    expect(summary).toMatchObject({ shipping: 0, tax: 0, discount: 0 });
  });

  it("accepts an expanded payment_intent object", () => {
    const summary = mapSessionToSummary(
      session({ payment_intent: { id: "pi_zzzzzzzzabcd1234" } }),
      [],
      catalog,
    );
    expect(summary.orderRef).toBe("ABCD1234");
  });
});
