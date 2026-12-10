import { components, internal } from "./_generated/api";
import { env } from "./_generated/server";
import { setupConvexAuth } from "@convex-dev/auth/server";
import { setupEmailPassword } from "@convex-dev/auth/methods/email-password/server";
import { setupGoogle } from "@convex-dev/auth/methods/google/server";

/** The frontend origin. `next dev` serves on port 3000. */
const SITE_URL = env.SITE_URL ?? "http://localhost:3000";

const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;

export const {
  signUpWithEmailPassword,
  completeSignUpWithEmailPassword,
  signInWithEmailPassword,
  changePassword,
  startPasswordRecovery,
  checkPasswordRecovery,
  completePasswordRecovery,
  // startChangeEmail and completeChangeEmail exist too; export them with a
  // /confirm-email-change page if you add "change email" to the account page.
} = setupEmailPassword(auth, {
  component: components.authEmail,
  passwordComponent: components.authPassword,
  emailSender: {
    kind: "resend",
    sendEmail: components.resend.lib.sendEmail,
    apiKey: env.RESEND_API_KEY,
    from: `${env.SENDER_NAME ?? "Resume Room"} <${env.SENDER_EMAIL}>`,
  },
  urls: {
    signUp: `${SITE_URL}/validate-email`,
    changeEmail: `${SITE_URL}/confirm-email-change`,
    recovery: `${SITE_URL}/reset-password`,
  },
}).attachUserCallbacks({ createUser: internal.users.createUser });

/**
 * "Continue with Google". Google sends the browser to the component's callback, which sends it
 * back to the page it started on, here or on localhost. A Google account whose verified email
 * already has an account signs into that account (see users.createUser).
 */
export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(auth, {
  component: components.authGoogle,
  allowedRedirectOrigins: [...new Set([new URL(SITE_URL).origin, "http://localhost:3000"])],
}).attachUserCallbacks({ createUser: internal.users.createUser, onSignIn: internal.users.googleSignedIn });
