import { httpRouter } from "convex/server";
import { registerRoutes } from "@convex-dev/stripe";
import { components, internal } from "./_generated/api";
import { addFromCheckout } from "./billing";

const http = httpRouter();

/*
 * Stripe's webhook, at https://<deployment>.convex.site/stripe/webhook. The component checks
 * the signature, skips events it has already handled and keeps its own copy of Stripe's data;
 * the handlers below then add a paid pack to the person's balance, or take back a refunded one.
 *
 * In Stripe, send at least: checkout.session.completed, checkout.session.async_payment_succeeded,
 * charge.refunded (and the component's other events, listed in its README).
 */
registerRoutes(http, components.stripe, {
  webhookPath: "/stripe/webhook",
  events: {
    "checkout.session.completed": async (ctx, event) => {
      await addFromCheckout(ctx, event.data.object.id);
    },
    // Payment methods that take a while (bank debits) complete the checkout before they're paid.
    "checkout.session.async_payment_succeeded": async (ctx, event) => {
      await addFromCheckout(ctx, event.data.object.id);
    },
    "charge.refunded": async (ctx, event) => {
      const charge = event.data.object;
      const intent = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
      if (!intent) return;
      await ctx.runMutation(internal.billing.takeBackRefund, { stripePaymentIntentId: intent, amountCents: charge.amount, refundedCents: charge.amount_refunded });
    },
  },
  onError: async (_ctx, error, { stage, event }) => {
    console.error(`Stripe webhook failed while ${stage === "signature" ? "checking the signature" : "processing"}`, event?.id, error);
  },
});

export default http;
