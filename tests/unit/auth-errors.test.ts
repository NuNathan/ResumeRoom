import { expect, test } from "vitest";
import { authErrorMessage, type AuthUserError } from "@/app/(auth)/auth-errors";

test.each<[AuthUserError, RegExp]>([
  [{ error: "INVALID_CREDENTIALS" }, /don't match/],
  [{ error: "USER_NOT_FOUND" }, /no account/],
  [{ error: "EMAIL_TAKEN" }, /already an account/],
  [{ error: "INVALID_EMAIL" }, /name@example.com/],
  [{ error: "RATE_LIMITED", retryAfterMs: 125_000 } as AuthUserError, /Wait 3 min/],
  [{ error: "RATE_LIMITED", retryAfterMs: 1 } as AuthUserError, /Wait 1 min/],
  [{ error: "PASSWORD_TOO_SHORT", minimumLength: 10 } as AuthUserError, /at least 10 characters/],
  [{ error: "OTHER_ERROR" } as AuthUserError, /Something went wrong/],
])("%j", (error, message) => {
  expect(authErrorMessage(error)).toMatch(message);
});
