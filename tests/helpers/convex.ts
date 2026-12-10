/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { getAuthUserId } from "@convex-dev/auth/server";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerEmail, registerResendStub, sentEmails } from "@convex-dev/auth/components/email/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerGoogleOauth } from "@convex-dev/auth/components/google/test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import schema from "@/convex/schema";

/*
 * A Convex backend in memory, with the same components as convex/convex.config.ts.
 * Auth is real: people sign up with a password, "open" the emailed link and get a
 * session. Emails are recorded by a stub instead of going to Resend.
 */

const modules = import.meta.glob("../../convex/**/*.ts");

export function backend() {
  const t = convexTest(schema, modules);
  registerCore(t, "auth");
  registerEmail(t, "authEmail");
  registerPassword(t, "authPassword");
  registerGoogleOauth(t, "authGoogle");
  registerResendStub(t, "resend");
  rateLimiter.register(t, "rateLimiter");
  return t;
}

export type Backend = ReturnType<typeof backend>;

export const PASSWORD = "correct horse battery staple";

/** The code in the most recent email to `email`, from its link. */
export async function codeFromEmail(t: Backend, email: string): Promise<string> {
  const mail = (await sentEmails(t)).filter((m) => m.to.includes(email)).at(-1);
  if (!mail) throw new Error(`No email was sent to ${email}.`);
  const code = `${mail.html ?? ""} ${mail.text ?? ""}`.match(/[?&]code=([^"&\s<]+)/)?.[1];
  if (!code) throw new Error(`The email to ${email} has no code link.`);
  return decodeURIComponent(code);
}

let visitors = 0;

/** A different visitor each time: the auth components rate-limit by IP address. */
export function visitor(t: Backend) {
  visitors++;
  return t.withRequestMetadata({ ip: `198.51.100.${visitors % 250}`, userAgent: "vitest" });
}

/** Sign up, validate the email from the link, and return a client signed in as that person. */
export async function signUp(t: Backend, email: string, name = "") {
  const browser = visitor(t);
  // The app's sign-up, as the form calls it: it checks for a Google account, then runs Convex Auth's.
  const started = await browser.mutation(api.emailAccounts.signUpWithEmailPassword, { email, password: PASSWORD });
  if (!started.success) throw new Error(`Sign-up failed: ${JSON.stringify(started.userError)}`);
  const done = await browser.mutation(api.auth.completeSignUpWithEmailPassword, {
    emailCode: await codeFromEmail(t, email),
    browserSecret: started.browserSecret,
  });
  if (done.status !== "complete") throw new Error(`Validation failed: ${JSON.stringify(done)}`);
  const as = browser.withIdentity(sessionIdentity(done.tokens));
  // What the app shell does on the first visit.
  await as.mutation(api.account.ensureProfile, { name });
  return as;
}

export type Client = Awaited<ReturnType<typeof signUp>>;

/**
 * Two people with their own libraries, to check that neither can touch the other's data.
 * Both are on a plan with plenty of AI runs, unless `plan` is false.
 */
export async function twoPeople({ plan = true }: { plan?: boolean } = {}) {
  const t = backend();
  const alice = await signUp(t, "alice@example.com", "Alice Example");
  const bob = await signUp(t, "bob@example.com", "Bob Example");
  if (plan) for (const as of [alice, bob]) await subscribe(t, as);
  return { t, alice, bob };
}

/** The signed-in person's user id. */
export async function userIdOf(as: Client): Promise<Id<"users">> {
  const id = await as.run((ctx) => getAuthUserId(ctx));
  if (!id) throw new Error("Not signed in.");
  return id;
}

/** Put someone on a paying plan, as Stripe's webhook would, with `runsPerMonth` AI runs. */
export async function subscribe(t: Backend, as: Client, runsPerMonth = 1000, used = 0) {
  const userId = await userIdOf(as);
  await t.run(async (ctx) => {
    const key = `test-${runsPerMonth}`;
    const plan =
      (await ctx.db.query("plans").withIndex("by_key", (q) => q.eq("key", key)).unique())?._id ??
      (await ctx.db.insert("plans", { key, name: "Test", runsPerMonth, priceCents: 500, currency: "cad", stripePriceId: `price_${key}`, active: true, order: 0 }));
    const now = Date.now();
    const fields = { userId, paying: true, planId: plan, runsPerMonth, runsUsed: used, periodStart: now - 1000, billingDate: now + 30 * 86_400_000, unlimited: false, subscriptionStatus: "active" as const, updatedAt: now };
    const row = await ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
    if (row) await ctx.db.patch("billing", row._id, fields);
    else await ctx.db.insert("billing", fields);
  });
  return userId;
}

/* ---------------------------------------------------------------- data builders */

export const job = (over: Partial<{ role: string; org: string; start: string; end: string | null; location: string }> = {}) => ({
  kind: "experience" as const,
  tags: [] as string[],
  role: "Engineer",
  org: "Acme",
  start: "2020-01",
  end: null,
  ...over,
});

export const skill = (name: string, group = "Languages") => ({ kind: "skill" as const, tags: [], name, group });

export const noTarget = { role: "", company: "", posting: "" };

/** An item with lines, and the ids of those lines in order. */
export async function addJob(as: Client, lines: string[] = ["one", "two", "three"], over: Parameters<typeof job>[0] = {}) {
  const id = await as.mutation(api.items.save, { data: job(over), bullets: lines.map((text) => ({ id: null, text })) });
  const bullets = await bulletIds(as, id);
  return { id, bullets };
}

export async function bulletIds(as: Client, itemId: Id<"items">): Promise<Id<"bullets">[]> {
  const lib = await as.query(api.library.get, {});
  const item = lib?.items.find((i) => i.id === itemId);
  if (!item || !("bullets" in item)) return [];
  return item.bullets.map((b) => b.id);
}

export async function newResume(as: Client, picks: { itemId: Id<"items">; bullets?: Id<"bullets">[] }[] = [], title = "Resume") {
  return await as.mutation(api.resumes.create, {
    title,
    target: noTarget,
    picks: picks.map((p) => ({ ...p, by: "you" as const })),
  });
}

export async function resume(as: Client, id: Id<"resumes">) {
  const r = (await as.query(api.resumes.list, {}))?.find((x) => x.id === id);
  if (!r) throw new Error("Resume not found");
  return r;
}
