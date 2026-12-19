/**
 * Server-only: the admin Orders API (milestone 5).
 *   GET  /api/admin/orders?view=toship|shipped|all&cursor=  → { orders, nextCursor }
 *   GET  /api/admin/orders?id=cs_...                        → { order }
 *   POST /api/admin/orders { action: "markShipped" | "markUnshipped", ... } → { order }
 */
import type Stripe from "stripe";
import {
  inView,
  isOrder,
  isSessionId,
  mapOrderDetail,
  mapOrderListItem,
  orderActionSchema,
  shipmentMetadata,
  type OrderListItem,
  type OrderView,
} from "./admin-orders-core";
import { requireAdmin } from "./admin-auth.server";
import { adminStripeErrorMessage } from "./admin-inventory.server";
import { getStripe, isMissingResource } from "@bpf/shared/stripe.server";

export type OrdersStripe = {
  checkout: {
    sessions: Pick<Stripe["checkout"]["sessions"], "list" | "retrieve" | "listLineItems">;
  };
  paymentIntents: Pick<Stripe["paymentIntents"], "update">;
};

/** Orders shown per page; at most this many sessions are scanned per request. */
export const PAGE_SIZE = 25;
const MAX_SCAN = 300;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const DETAIL_EXPAND = ["payment_intent.latest_charge"];

export async function listOrders(
  stripe: OrdersStripe,
  view: OrderView,
  cursor: string | undefined,
): Promise<{ orders: OrderListItem[]; nextCursor: string | null }> {
  const orders: OrderListItem[] = [];
  let after = cursor;
  let scanned = 0;
  // Filtering happens after Stripe returns a page, so keep paging until the page is full.
  for (;;) {
    const page = await stripe.checkout.sessions.list({
      status: "complete",
      limit: 100,
      expand: ["data.payment_intent.latest_charge"],
      ...(after ? { starting_after: after } : {}),
    });
    for (const session of page.data) {
      scanned += 1;
      after = session.id;
      if (!isOrder(session)) continue;
      const order = mapOrderListItem(session);
      if (inView(order, view)) orders.push(order);
      if (orders.length >= PAGE_SIZE) {
        const more = page.has_more || session !== page.data[page.data.length - 1];
        return { orders, nextCursor: more ? session.id : null };
      }
    }
    if (!page.has_more || !page.data.length) return { orders, nextCursor: null };
    if (scanned >= MAX_SCAN) return { orders, nextCursor: after ?? null };
  }
}

async function getOrder(stripe: OrdersStripe, id: string) {
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(id, { expand: DETAIL_EXPAND });
  } catch (error) {
    if (isMissingResource(error)) return null;
    throw error;
  }
  if (!isOrder(session)) return null;
  const items = await stripe.checkout.sessions
    .listLineItems(id, { limit: 100, expand: ["data.price.product"] })
    .autoPagingToArray({ limit: 500 });
  return mapOrderDetail(session, items);
}

const VIEWS: readonly OrderView[] = ["toship", "shipped", "all"];

export async function handleOrders(
  request: Request,
  deps: { stripe?: OrdersStripe; auth?: typeof requireAdmin; now?: () => Date } = {},
): Promise<Response> {
  const user = await (deps.auth ?? requireAdmin)(request);
  if (user instanceof Response) return user;
  try {
    const stripe = deps.stripe ?? getStripe();
    if (request.method === "GET") {
      const url = new URL(request.url);
      const id = url.searchParams.get("id");
      if (id !== null) {
        if (!isSessionId(id)) return json({ error: "Unknown order." }, 400);
        const order = await getOrder(stripe, id);
        return order ? json({ order }) : json({ error: "That order wasn't found." }, 404);
      }
      const viewParam = url.searchParams.get("view") ?? "toship";
      const view = (VIEWS as readonly string[]).includes(viewParam)
        ? (viewParam as OrderView)
        : "toship";
      const cursor = url.searchParams.get("cursor") ?? undefined;
      if (cursor !== undefined && !isSessionId(cursor)) return json({ error: "Bad cursor." }, 400);
      return json(await listOrders(stripe, view, cursor));
    }
    if (request.method === "POST") {
      const parsed = orderActionSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        return json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, 400);
      }
      const action = parsed.data;
      const before = await getOrder(stripe, action.sessionId);
      if (!before) return json({ error: "That order wasn't found." }, 404);
      if (!before.paymentIntentId) {
        return json({ error: "This order has no payment to record shipping on." }, 409);
      }
      await stripe.paymentIntents.update(before.paymentIntentId, {
        metadata: shipmentMetadata(action, user.email, (deps.now ?? (() => new Date()))()),
      });
      console.log(
        JSON.stringify({
          msg: "admin order update",
          by: user.email,
          action: action.action,
          sessionId: action.sessionId,
          ...(action.action === "markShipped" ? { carrier: action.carrier } : {}),
        }),
      );
      const order = await getOrder(stripe, action.sessionId);
      return json({ order });
    }
    return json({ error: "Method not allowed" }, 405);
  } catch (error) {
    console.error("admin orders failed", error);
    return json({ error: adminStripeErrorMessage(error) }, 502);
  }
}
