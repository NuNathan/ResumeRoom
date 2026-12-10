import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { sessionIdentity } from "@convex-dev/auth/test";
import type { FunctionReference } from "convex/server";
import { api, components } from "@/convex/_generated/api";
// Not a public entry point of the package: the callback the Google component's HTTP route runs.
import { runCallback } from "../../node_modules/@convex-dev/auth/dist/lib/oauth/callback.js";
import type { Id } from "@/convex/_generated/dataModel";
import { sentEmails } from "@convex-dev/auth/components/email/test";
import { backend, PASSWORD, signUp, userIdOf, visitor, type Backend } from "../helpers/convex";

/*
 * "Continue with Google", through the real flow: the app starts it, Google's callback comes back
 * to the deployment with a code, the code is exchanged at Google's token endpoint (faked here),
 * and the browser finishes with the ticket it was sent back with.
 */

const CLIENT_ID = "test-client.apps.googleusercontent.com";

type GoogleAccount = { sub: string; email?: string; email_verified?: boolean; name?: string };

/** The account Google's token endpoint vouches for, for the next exchange. */
let account: GoogleAccount;

const base64url = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

beforeEach(() => {
  // The app's names for the OAuth client, and the names the component reads them under (convex-test
  // doesn't map one to the other as a deployment does).
  vi.stubEnv("AUTH_GOOGLE_CLIENT_ID", CLIENT_ID);
  vi.stubEnv("AUTH_GOOGLE_CLIENT_SECRET", "test-secret");
  vi.stubEnv("CLIENT_ID", CLIENT_ID);
  vi.stubEnv("CLIENT_SECRET", "test-secret");
  // Inside a component, the deployment's HTTP address includes the component's prefix: the
  // callback URL Google is sent back to is built from it.
  vi.stubEnv("CONVEX_SITE_URL", "https://test-deployment.convex.site/oauth/google");
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith("https://oauth2.googleapis.com/token")) return real(input, init);
    // Google signs its id_token; the callback takes it straight from Google over https and only
    // checks its claims, so this one needn't be signed.
    const claims = { iss: "https://accounts.google.com", aud: CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 3600, ...account };
    const idToken = `${base64url({ alg: "RS256", typ: "JWT" })}.${base64url(claims)}.signature`;
    return Response.json({ id_token: idToken, access_token: "ya29.test", token_type: "Bearer", expires_in: 3600 });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const profileOf = (t: Backend, userId: Id<"users">) =>
  t.run((ctx) => ctx.db.query("profiles").withIndex("by_userId", (q) => q.eq("userId", userId)).unique());

/**
 * What the Google component's callback route does when Google sends the browser back with a code:
 * the package's own callback, with the component's functions for its two writes.
 */
async function googleCallback(t: Backend, state: string) {
  // The component's internal functions, which only its own route calls in a deployment.
  const provider = (components as unknown as { authGoogle: { provider: Record<string, FunctionReference<"mutation", "internal">> } }).authGoogle.provider;
  return await runCallback({
    path: "/oauth/google/callback",
    params: { state, code: "google-code", error: null, errorDescription: null },
    claim: (stateHash: string) => t.mutation(provider.claimAuthorizationRequest, { stateHash }),
    mintTicket: (request: { stateHash: string }, ticket: object) => t.mutation(provider.createTicket, { stateHash: request.stateHash, ...ticket }),
    exchangeConfig: () => ({
      providerName: "google",
      tokenEndpoint: "https://oauth2.googleapis.com/token",
      clientId: CLIENT_ID,
      clientSecret: () => "test-secret",
      issuers: ["https://accounts.google.com", "accounts.google.com"],
    }),
    redirectStatus: 302,
  });
}

/** Sign in with Google as `who`, the way the browser does, and return the signed-in client. */
async function continueWithGoogle(t: Backend, who: GoogleAccount) {
  account = who;
  const browser = visitor(t);
  const start = await browser.mutation(api.auth.startSignInWithGoogle, { redirectTo: "http://localhost:3000/sign-in" });
  const toGoogle = new URL(start.redirect);
  expect(toGoogle.origin).toBe("https://accounts.google.com");
  expect(toGoogle.searchParams.get("client_id")).toBe(CLIENT_ID);

  // Google sends the browser back to the deployment's callback. convex-test serves only the app's
  // own HTTP routes, so the component's callback code runs here, against its functions.
  const back = await googleCallback(t, toGoogle.searchParams.get("state")!);
  const toApp = new URL(back.headers.get("location")!);
  expect(toApp.origin + toApp.pathname).toBe("http://localhost:3000/sign-in");
  const code = toApp.searchParams.get("convexAuthCode");
  if (!code) throw new Error(`The callback sent no code: ${toApp}`);

  const done = await browser.mutation(api.auth.completeSignInWithGoogle, { state: start.state, code });
  if (done.status !== "complete") throw new Error(`Sign-in failed: ${JSON.stringify(done)}`);
  return browser.withIdentity(sessionIdentity(done.tokens));
}

describe("Continue with Google", () => {
  test("a new Google account makes an account, with Google's name and email on the profile", async () => {
    const t = backend();
    const ada = await continueWithGoogle(t, { sub: "g-ada", email: "ada@gmail.com", email_verified: true, name: "Ada Lovelace" });
    await ada.mutation(api.account.ensureProfile, {});
    expect(await ada.query(api.account.info, {})).toMatchObject({ signUpMethod: "google", email: "ada@gmail.com" });
    expect(await profileOf(t, await userIdOf(ada))).toMatchObject({ name: "Ada Lovelace", email: "ada@gmail.com" });
  });

  test("signing in again with the same Google account is the same account", async () => {
    const t = backend();
    const first = await continueWithGoogle(t, { sub: "g-ada", email: "ada@gmail.com", email_verified: true });
    const again = await continueWithGoogle(t, { sub: "g-ada", email: "ada@gmail.com", email_verified: true });
    expect(await userIdOf(again)).toBe(await userIdOf(first));
  });

  test("a Google account with the verified email of an existing account signs into that account", async () => {
    const t = backend();
    const alice = await signUp(t, "alice@example.com", "Alice");
    // Case doesn't matter.
    const viaGoogle = await continueWithGoogle(t, { sub: "g-alice", email: "Alice@Example.com", email_verified: true, name: "Alice G" });
    expect(await userIdOf(viaGoogle)).toBe(await userIdOf(alice));
    // Still an email account, with its password and profile as they were.
    expect(await viaGoogle.query(api.account.info, {})).toMatchObject({ signUpMethod: "emailPassword", email: "alice@example.com" });
    expect(await profileOf(t, await userIdOf(alice))).toMatchObject({ name: "Alice" });
  });

  test("an email Google hasn't verified isn't trusted to link: it's a new account", async () => {
    const t = backend();
    const alice = await signUp(t, "alice@example.com", "Alice");
    const other = await continueWithGoogle(t, { sub: "g-imposter", email: "alice@example.com", email_verified: false });
    expect(await userIdOf(other)).not.toBe(await userIdOf(alice));
  });
});

describe("an email sign-up on an address that signs in with Google", () => {
  const startSignUp = (t: Backend, email: string) => visitor(t).mutation(api.emailAccounts.signUpWithEmailPassword, { email, password: PASSWORD });
  const users = (t: Backend) => t.run((ctx) => ctx.db.query("users").take(10));

  test("is refused, and points to Google: no account is made and no email sent", async () => {
    const t = backend();
    await continueWithGoogle(t, { sub: "g-ada", email: "ada@gmail.com", email_verified: true });
    const before = await users(t);
    // Case doesn't matter.
    await expect(startSignUp(t, "Ada@Gmail.com")).rejects.toThrow(/signs in with Google/);
    expect(await users(t)).toEqual(before);
    expect(await sentEmails(t)).toEqual([]);
  });

  test("goes ahead when Google hasn't verified the address: it may not be theirs", async () => {
    const t = backend();
    await continueWithGoogle(t, { sub: "g-someone", email: "ada@example.com", email_verified: false });
    expect(await startSignUp(t, "ada@example.com")).toMatchObject({ success: true });
  });

  test("an account from before this check (no verified flag stored) is caught at its next Google sign-in", async () => {
    const t = backend();
    const ada = await continueWithGoogle(t, { sub: "g-ada", email: "ada@gmail.com", email_verified: true });
    const userId = await userIdOf(ada);
    await t.run((ctx) => ctx.db.patch("users", userId, { emailKey: undefined, emailVerified: undefined }));
    const asks = () => visitor(t).mutation(api.emailAccounts.signsInWithGoogle, { email: "ada@gmail.com" });
    expect(await asks()).toBe(false);
    await continueWithGoogle(t, { sub: "g-ada", email: "ada@gmail.com", email_verified: true });
    expect(await asks()).toBe(true);
    await expect(startSignUp(t, "ada@gmail.com")).rejects.toThrow(/signs in with Google/);
  });

  test("sign-in and reset can ask whether an address signs in with Google", async () => {
    const t = backend();
    await continueWithGoogle(t, { sub: "g-ada", email: "ada@gmail.com", email_verified: true });
    await continueWithGoogle(t, { sub: "g-bob", email: "bob@example.com", email_verified: false });
    const asks = (email: string) => visitor(t).mutation(api.emailAccounts.signsInWithGoogle, { email });
    expect(await asks("ADA@gmail.com")).toBe(true);
    expect(await asks("bob@example.com")).toBe(false);
    expect(await asks("nobody@example.com")).toBe(false);
  });

  test("the lookups are limited per IP, so they can't be used to list who has an account", async () => {
    const t = backend();
    const browser = visitor(t);
    for (let n = 0; n < 60; n++) await browser.mutation(api.emailAccounts.signsInWithGoogle, { email: `x${n}@example.com` });
    expect(await browser.mutation(api.emailAccounts.signUpWithEmailPassword, { email: "new@example.com", password: PASSWORD })).toMatchObject({
      success: false,
      userError: { error: "RATE_LIMITED" },
    });
    // Another IP isn't held back.
    expect(await visitor(t).mutation(api.emailAccounts.signsInWithGoogle, { email: "x@example.com" })).toBe(false);
  });
});
