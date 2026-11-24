import { createFileRoute } from "@tanstack/react-router";

// Stripe webhook endpoint: POST /api/stripe/webhook (server-only, no page).
// Configure it in Stripe with the events in src/lib/stripe-webhook.ts (see docs/stripe-setup.md).
export const Route = createFileRoute("/api/stripe/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleStripeWebhook } = await import("@/lib/stripe-webhook.server");
        return handleStripeWebhook(request);
      },
    },
  },
});
