import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authEmail from "@convex-dev/auth/components/email/convex.config.js";
import authPassword from "@convex-dev/auth/components/password/convex.config.js";
import resend from "@convex-dev/resend/convex.config.js";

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
    /** Where the frontend is served. Emailed links point here. */
    SITE_URL: v.optional(v.string()),
  },
});

app.use(auth);
app.use(authEmail);
app.use(authPassword);
app.use(resend);

export default app;
