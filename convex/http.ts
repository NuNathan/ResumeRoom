import { httpRouter } from "convex/server";
import { registerRoutes } from "@convex-dev/stripe";
import { components } from "./_generated/api";
import { syncFromStripe } from "./billing";

const http = httpRouter();

/*
 * Stripe's webhook, at https://<deployment>.convex.site/stripe/webhook. The component checks
 * the signature, skips events it has already handled and keeps its own copy of Stripe's data;
 * the handlers below then bring the person's plan up to date from Stripe.
 *
 * In Stripe, send at least: checkout.session.completed, customer.subscription.created,
 * customer.subscription.updated, customer.subscription.deleted, invoice.paid,
 * invoice.payment_failed (and the component's other events, listed in its README).
 */
registerRoutes(http, components.stripe, {
  webhookPath: "/stripe/webhook",
  events: {
    "customer.subscription.created": (ctx, event) => syncFromStripe(ctx, event.data.object.id),
    "customer.subscription.updated": (ctx, event) => syncFromStripe(ctx, event.data.object.id),
    "customer.subscription.deleted": (ctx, event) => syncFromStripe(ctx, event.data.object.id),
    "checkout.session.completed": async (ctx, event) => {
      const sub = event.data.object.subscription;
      if (sub) await syncFromStripe(ctx, typeof sub === "string" ? sub : sub.id);
    },
  },
  onError: async (_ctx, error, { stage, event }) => {
    console.error(`Stripe webhook failed while ${stage === "signature" ? "checking the signature" : "processing"}`, event?.id, error);
  },
});

export default http;
