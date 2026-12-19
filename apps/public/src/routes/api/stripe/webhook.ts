import { createFileRoute } from "@tanstack/react-router";

// Stripe webhook endpoint: POST /api/stripe/webhook (server-only, no page).
// Historical webhook events are in packages/shared/src/stripe-webhook.ts.
export const Route = createFileRoute("/api/stripe/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleStripeWebhook } = await import("../../../lib/stripe-webhook.server");
        return handleStripeWebhook(request);
      },
    },
  },
});
