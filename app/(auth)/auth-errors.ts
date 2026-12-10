import type {
  CompletePasswordRecoveryResult,
  CompletePasswordRecoveryState,
  CompleteSignUpState,
  SignInResult,
  SignUpResult,
  StartPasswordRecoveryResult,
} from "@convex-dev/auth/methods/email-password/react";
import type { OauthFlowError } from "@convex-dev/auth/methods/google/react";
import { ConvexError } from "convex/values";

type ErrorOf<T> = T extends { status: "error"; userError: infer U } ? U : T extends { success: false; userError: infer U } ? U : never;

/** Every error the sign-in, sign-up and reset flows can report. */
export type AuthUserError =
  | ErrorOf<SignInResult>
  | ErrorOf<SignUpResult>
  | ErrorOf<StartPasswordRecoveryResult>
  | ErrorOf<CompletePasswordRecoveryResult>
  | ErrorOf<CompleteSignUpState>
  | ErrorOf<CompletePasswordRecoveryState>;

const minutes = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} min`;

/** What to tell someone, for each error. A new error code from Convex Auth breaks the build here. */
export function authErrorMessage(u: AuthUserError): string {
  switch (u.error) {
    case "INVALID_CREDENTIALS":
      return "That email and password don't match. Try again, or reset your password.";
    case "USER_NOT_FOUND":
    case "EMAIL_NOT_FOUND":
      return "There's no account with that email. Check it, or create an account.";
    case "EMAIL_TAKEN":
      return "There's already an account with that email. Sign in instead.";
    case "INVALID_EMAIL":
      return "Enter an email address like name@example.com.";
    case "RATE_LIMITED":
      return `Too many tries. Wait ${minutes(u.retryAfterMs)} and try again.`;
    case "PASSWORD_TOO_SHORT":
      return `Use at least ${u.minimumLength} characters.`;
    case "PASSWORD_TOO_LONG":
      return `Use at most ${u.maximumLength} characters.`;
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Your password can't start or end with a space.";
    case "PASSWORD_TOO_COMMON":
      return "That password is too common. Pick something harder to guess.";
    case "INVALID_CHALLENGE":
    case "INCORRECT_CODE":
      return "This link has expired or was already used. Ask for a new one.";
    case "MISSING_SECRET":
      return "Open this link in the browser you started from. Or start again here.";
    case "OTHER_ERROR":
      return "Something went wrong. Check your connection and try again.";
    default:
      u satisfies never;
      return "Something went wrong. Try again.";
  }
}

/** What to tell someone when Google sign-in fails, after Google sent them back or while starting. */
export function googleErrorMessage(e: OauthFlowError): string {
  switch (e.error) {
    case "ACCESS_DENIED":
      return "Google sign-in was cancelled. Try again, or use your email.";
    case "EXPIRED":
      return "That sign-in took too long or was already used. Try again.";
    case "INVALID_FLOW":
      return "Finish signing in with Google in the browser you started from. Or start again here.";
    case "OTHER_ERROR":
      // Turned down on purpose by the server (too many tries, say): its message says why.
      return refusalMessage(e.cause) ?? "Couldn't sign in with Google. Check your connection and try again.";
    default:
      e satisfies never;
      return "Something went wrong. Try again.";
  }
}

/** The message a sign-in step was turned down with on purpose (a ConvexError with text), if any. */
export function refusalMessage(cause: unknown): string | undefined {
  return cause instanceof ConvexError && typeof cause.data === "string" ? cause.data : undefined;
}
