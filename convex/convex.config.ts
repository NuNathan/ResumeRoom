import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authEmail from "@convex-dev/auth/components/email/convex.config.js";
import authPassword from "@convex-dev/auth/components/password/convex.config.js";
import authGoogle from "@convex-dev/auth/components/google/convex.config.js";
import resend from "@convex-dev/resend/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import stripe from "@convex-dev/stripe/convex.config.js";

const app = defineApp({
  env: {
    // Email + password: verification and reset links are sent through Resend.
    RESEND_API_KEY: v.string(),
    /**
     * The From address. onboarding@resend.dev works without a domain but only delivers to
     * the email on your Resend account; for anyone else, use an address on a verified domain.
     */
    SENDER_EMAIL: v.string(),
    SENDER_NAME: v.optional(v.string()),
    /**
     * "Continue with Google": the OAuth client's id and secret, from Google Cloud (Google Auth
     * Platform > Clients). Its redirect URI is <deployment>.convex.site/oauth/google/callback.
     */
    AUTH_GOOGLE_CLIENT_ID: v.string(),
    AUTH_GOOGLE_CLIENT_SECRET: v.string(),
    /** Where the frontend is served. Emailed links point here. */
    SITE_URL: v.optional(v.string()),
    /**
     * Gemini, for the agents that read the job post at its link and research the company.
     * Without it, AI works from the pasted job post only.
     */
    GEMINI_API_KEY: v.optional(v.string()),
    /**
     * Claude, for choosing what goes on a resume (Haiku) and writing cover letters (Sonnet).
     * Without it, "Let AI choose" falls back to keyword matching in the browser and AI letters are off.
     */
    ANTHROPIC_API_KEY: v.optional(v.string()),
    /**
     * Stripe, for the packs of AI applications people buy. The secret key (sk_test_... or sk_live_...)
     * and the signing secret of the webhook endpoint at <deployment>.convex.site/stripe/webhook.
     * Without them, nobody can buy; AI still works for accounts given unlimited use.
     */
    STRIPE_SECRET_KEY: v.optional(v.string()),
    STRIPE_WEBHOOK_SECRET: v.optional(v.string()),
  },
});

app.use(auth);
app.use(authEmail);
app.use(authPassword);
// Google sends people back to <deployment>.convex.site/oauth/google/callback.
app.use(authGoogle, {
  httpPrefix: "/oauth/google",
  env: { CLIENT_ID: app.env.AUTH_GOOGLE_CLIENT_ID, CLIENT_SECRET: app.env.AUTH_GOOGLE_CLIENT_SECRET },
});
app.use(resend);
app.use(rateLimiter);
app.use(stripe);

export default app;
