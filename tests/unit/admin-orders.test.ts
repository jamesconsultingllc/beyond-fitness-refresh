// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import {
  addressLines,
  mapOrderDetail,
  mapOrderListItem,
  shipmentMetadata,
  trackingUrl,
} from "../../apps/admin/src/lib/admin-orders-core";
import { handleOrders, type OrdersStripe } from "../../apps/admin/src/lib/admin-orders.server";
import { shouldUpdateStatus } from "@bpf/shared/stripe-webhook";

type PI = {
  id: string;
  metadata: Record<string, string>;
  latest_charge: { amount_refunded: number };
};

function session(
  n: number,
  opts: { paid?: boolean; pi?: PI | null; total?: number } = {},
): Stripe.Checkout.Session {
  const pi =
    opts.pi === undefined
      ? {
          id: `pi_${n}`,
          metadata: { fulfillment_status: "ready_to_ship" },
          latest_charge: { amount_refunded: 0 },
        }
      : opts.pi;
  return {
    id: `cs_test_${n}`,
    object: "checkout.session",
    status: "complete",
    payment_status: opts.paid === false ? "unpaid" : "paid",
    created: 1795000000 + n,
    livemode: false,
    currency: "usd",
    amount_total: opts.total ?? 5000,
    amount_subtotal: 4500,
    total_details: { amount_shipping: 500, amount_tax: 0, amount_discount: 0 },
    customer_details: { name: `Buyer ${n}`, email: `b${n}@example.com`, phone: null },
    collected_information: {
      shipping_details: {
        name: `Buyer ${n}`,
        address: {
          line1: "1 Main St",
          line2: null,
          city: "Austin",
          state: "TX",
          postal_code: "78701",
          country: "US",
        },
      },
    },
    payment_intent: pi,
  } as unknown as Stripe.Checkout.Session;
}

let sessions: Stripe.Checkout.Session[];
const piUpdates: { id: string; metadata: Record<string, string> }[] = [];

const stripe = {
  checkout: {
    sessions: {
      list: vi.fn(async (params: { starting_after?: string; limit: number }) => {
        const start = params.starting_after
          ? sessions.findIndex((s) => s.id === params.starting_after) + 1
          : 0;
        const data = sessions.slice(start, start + params.limit);
        return { data, has_more: start + params.limit < sessions.length };
      }),
      retrieve: vi.fn(async (id: string) => {
        const s = sessions.find((x) => x.id === id);
        if (!s) throw Object.assign(new Error("No such session"), { code: "resource_missing" });
        return s;
      }),
      listLineItems: vi.fn(() => ({
        autoPagingToArray: async () => [
          {
            description: "Hoodie",
            quantity: 2,
            amount_subtotal: 9000,
            price: {
              unit_amount: 4500,
              nickname: "L",
              metadata: { variant: "L" },
              product: { name: "BPF Hoodie", metadata: { color: "Black" } },
            },
          },
        ],
      })),
    },
  },
  paymentIntents: {
    update: vi.fn(async (id: string, params: { metadata: Record<string, string> }) => {
      piUpdates.push({ id, metadata: params.metadata });
      const s = sessions.find((x) => (x.payment_intent as PI | null)?.id === id)!;
      const pi = s.payment_intent as PI;
      for (const [k, v] of Object.entries(params.metadata)) {
        if (v === "") delete pi.metadata[k];
        else pi.metadata[k] = v;
      }
      return pi;
    }),
  },
} as unknown as OrdersStripe;

const auth = async () => ({ email: "rudy@example.com" });
const get = (query: string) =>
  handleOrders(new Request(`https://shop.example.dev/api/admin/orders${query}`), { stripe, auth });
const post = (body: unknown) =>
  handleOrders(
    new Request("https://shop.example.dev/api/admin/orders", {
      method: "POST",
      body: JSON.stringify(body),
    }),
    { stripe, auth, now: () => new Date("2026-11-24T12:00:00Z") },
  );

beforeEach(() => {
  sessions = [];
  piUpdates.length = 0;
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("order mapping", () => {
  it("maps list rows with status from shipping and refunds", () => {
    expect(mapOrderListItem(session(1))).toMatchObject({
      id: "cs_test_1",
      ref: "PI_1",
      customerName: "Buyer 1",
      total: 5000,
      status: "to_ship",
      shipped: false,
    });
    const shipped = session(2, {
      pi: {
        id: "pi_2",
        metadata: { fulfillment_status: "shipped" },
        latest_charge: { amount_refunded: 0 },
      },
    });
    expect(mapOrderListItem(shipped).status).toBe("shipped");
    const refunded = session(3, {
      pi: { id: "pi_3", metadata: {}, latest_charge: { amount_refunded: 5000 } },
    });
    expect(mapOrderListItem(refunded).status).toBe("refunded");
    const partly = session(4, {
      pi: { id: "pi_4", metadata: {}, latest_charge: { amount_refunded: 1000 } },
    });
    expect(mapOrderListItem(partly).status).toBe("partly_refunded");
  });

  it("maps the detail: full address, line items and totals", () => {
    const d = mapOrderDetail(session(1), [
      {
        description: "Tee",
        quantity: 1,
        amount_subtotal: 2500,
        price: {
          unit_amount: 2500,
          nickname: null,
          metadata: { variant: "M" },
          product: { name: "BPF Tee", metadata: { color: "White" } },
        },
      } as unknown as Stripe.LineItem,
    ]);
    expect(d.items).toEqual([
      {
        name: "BPF Tee",
        color: "White",
        size: "M",
        quantity: 1,
        unitAmount: 2500,
        amountTotal: 2500,
      },
    ]);
    expect(addressLines(d.shipTo!)).toEqual(["Buyer 1", "1 Main St", "Austin, TX 78701"]);
    expect(d).toMatchObject({
      subtotal: 4500,
      shipping: 500,
      paymentIntentId: "pi_1",
      shipment: null,
    });
  });

  it("falls back to the customer's address when there are no shipping details", () => {
    const s = session(1);
    (s as { collected_information: unknown }).collected_information = null;
    (s.customer_details as { address: unknown }).address = {
      line1: "9 Elm",
      line2: null,
      city: "Dallas",
      state: "TX",
      postal_code: "75201",
      country: "US",
    };
    expect(addressLines(mapOrderDetail(s, []).shipTo!)).toEqual([
      "Buyer 1",
      "9 Elm",
      "Dallas, TX 75201",
    ]);
  });

  it("builds carrier tracking links", () => {
    expect(trackingUrl("USPS", "9400 1000")).toContain("tLabels=94001000");
    expect(trackingUrl("UPS", "1Z999")).toContain("tracknum=1Z999");
    expect(trackingUrl("FedEx", "1234")).toContain("trknbr=1234");
    expect(trackingUrl("Other", "1234")).toBeNull();
  });

  it("shipment metadata sets and clears the fields", () => {
    const now = new Date("2026-11-24T12:00:00Z");
    expect(
      shipmentMetadata(
        { action: "markShipped", sessionId: "cs_test_1", carrier: "UPS", trackingNumber: "1Z 99" },
        "a@b.c",
        now,
      ),
    ).toEqual({
      fulfillment_status: "shipped",
      carrier: "UPS",
      tracking_number: "1Z99",
      shipped_at: "2026-11-24T12:00:00.000Z",
      shipped_by: "a@b.c",
    });
    expect(shipmentMetadata({ action: "markUnshipped", sessionId: "cs_test_1" }, "x", now)).toEqual(
      {
        fulfillment_status: "ready_to_ship",
        carrier: "",
        tracking_number: "",
        shipped_at: "",
        shipped_by: "",
      },
    );
  });

  it("the webhook never reopens a shipped order", () => {
    expect(shouldUpdateStatus("shipped", "ready_to_ship")).toBe(false);
    expect(shouldUpdateStatus("ready_to_ship", "ready_to_ship")).toBe(false);
    expect(shouldUpdateStatus(undefined, "ready_to_ship")).toBe(true);
  });
});

describe("GET /api/admin/orders", () => {
  it("lists only paid orders, filtered by view", async () => {
    sessions = [
      session(1),
      session(2, { paid: false }),
      session(3, {
        pi: {
          id: "pi_3",
          metadata: { fulfillment_status: "shipped" },
          latest_charge: { amount_refunded: 0 },
        },
      }),
      session(4, { pi: { id: "pi_4", metadata: {}, latest_charge: { amount_refunded: 5000 } } }),
    ];
    const ids = async (view: string) =>
      ((await (await get(`?view=${view}`)).json()) as { orders: { id: string }[] }).orders.map(
        (o) => o.id,
      );
    expect(await ids("toship")).toEqual(["cs_test_1"]);
    expect(await ids("shipped")).toEqual(["cs_test_3"]);
    expect(await ids("all")).toEqual(["cs_test_1", "cs_test_3", "cs_test_4"]);
  });

  it("pages 25 at a time with a cursor", async () => {
    sessions = Array.from({ length: 30 }, (_, i) => session(i + 1));
    const first = (await (await get("?view=all")).json()) as {
      orders: unknown[];
      nextCursor: string;
    };
    expect(first.orders).toHaveLength(25);
    expect(first.nextCursor).toBe("cs_test_25");
    const second = (await (await get(`?view=all&cursor=${first.nextCursor}`)).json()) as {
      orders: unknown[];
      nextCursor: string | null;
    };
    expect(second.orders).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
  });

  it("returns one order's detail, 404 for unknown or unpaid, 400 for a bad id", async () => {
    sessions = [session(1), session(2, { paid: false })];
    const res = await get("?id=cs_test_1");
    expect(res.status).toBe(200);
    const { order } = (await res.json()) as { order: { items: { name: string }[] } };
    expect(order.items[0]!.name).toBe("BPF Hoodie");
    expect((await get("?id=cs_test_9")).status).toBe(404);
    expect((await get("?id=cs_test_2")).status).toBe(404);
    expect((await get("?id=../etc")).status).toBe(400);
  });

  it("requires admin sign-in", async () => {
    const res = await handleOrders(new Request("https://shop.example.dev/api/admin/orders"), {
      stripe,
      auth: async () => new Response("no", { status: 401 }),
    });
    expect(res.status).toBe(401);
  });
});

describe("POST /api/admin/orders", () => {
  it("marks an order shipped, then undoes it", async () => {
    sessions = [session(1)];
    const res = await post({
      action: "markShipped",
      sessionId: "cs_test_1",
      carrier: "USPS",
      trackingNumber: "9400 1111",
    });
    expect(res.status).toBe(200);
    const { order } = (await res.json()) as {
      order: { status: string; shipment: { carrier: string; trackingNumber: string } };
    };
    expect(order.status).toBe("shipped");
    expect(order.shipment).toMatchObject({ carrier: "USPS", trackingNumber: "94001111" });
    expect(piUpdates[0]!.metadata).toMatchObject({ shipped_by: "rudy@example.com" });

    const undo = await post({ action: "markUnshipped", sessionId: "cs_test_1" });
    const after = (await undo.json()) as { order: { status: string; shipment: unknown } };
    expect(after.order).toMatchObject({ status: "to_ship", shipment: null });
  });

  it("validates input", async () => {
    sessions = [session(1)];
    expect(
      (
        await post({
          action: "markShipped",
          sessionId: "cs_test_1",
          carrier: "DHL",
          trackingNumber: "",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await post({
          action: "markShipped",
          sessionId: "cs_test_1",
          carrier: "UPS",
          trackingNumber: "<script>",
        })
      ).status,
    ).toBe(400);
    expect((await post({ action: "markShipped", sessionId: "nope" })).status).toBe(400);
    expect(
      (
        await post({
          action: "markShipped",
          sessionId: "cs_test_9",
          carrier: "UPS",
          trackingNumber: "",
        })
      ).status,
    ).toBe(404);
    expect(stripe.paymentIntents.update).not.toHaveBeenCalled();
  });

  it("refuses orders without a payment to record on", async () => {
    sessions = [session(1, { pi: null })];
    const res = await post({ action: "markUnshipped", sessionId: "cs_test_1" });
    expect(res.status).toBe(409);
  });
});
