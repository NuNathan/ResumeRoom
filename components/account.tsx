"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { DEFAULT_MIN_PASSWORD_LENGTH } from "@convex-dev/auth/methods/email-password";
import { clearLibrary, confirmCheckout, errorMessage, loadSampleData } from "@/lib/store";
import type { Billing } from "@/lib/types";
import { plural } from "@/lib/format";
import { useApp, useSignOut } from "./app-shell";
import { PlanChoices, day, useStripeLink } from "./plans";
import { PRIVACY_PATH, SOURCE_URL, TERMS_PATH, policyLinkClass } from "./policy-links";
import { Button, ConfirmDialog, Field, toast } from "./ui";

export function Account() {
  const state = useApp();
  const signOut = useSignOut();
  const [confirm, setConfirm] = useState<"delete" | "sample" | null>(null);
  const empty = state.items.length === 0 && state.resumes.length === 0;
  const google = state.account.signUpMethod === "google";

  const loadSample = () =>
    loadSampleData()
      .then(() => toast("Loaded the sample library"))
      .catch((e) => toast(errorMessage(e, "Couldn't load the sample library. Try again.")));

  return (
    <div className="mx-auto max-w-3xl px-4 pt-8 pb-24 sm:px-6 lg:pt-12">
      <h1 className="display text-4xl sm:text-5xl">Account</h1>

      <section aria-labelledby="signin-h" className="mt-10 rounded-paper bg-sheet p-6 shadow-paper sm:p-8">
        <h2 id="signin-h" className="display-semi text-xl">
          Sign-in
        </h2>
        <dl className="mt-4 grid gap-1 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-ink-2">Name</dt>
          <dd className="font-medium">{state.profile.name || "Not set"}</dd>
          <dt className="text-ink-2">{google ? "Signs in with" : "Email"}</dt>
          <dd className="font-medium">{google ? "Google" : state.account.email || "Not set"}</dd>
        </dl>
        {!google && <ChangePassword />}
      </section>

      <PlanSection billing={state.account.billing} />

      <section aria-labelledby="data-h" className="mt-6 rounded-paper bg-sheet p-6 shadow-paper sm:p-8">
        <h2 id="data-h" className="display-semi text-xl">
          Your data
        </h2>
        <p className="mt-2 text-sm text-ink-2">
          {plural(state.items.length, "item")} in your library and {plural(state.resumes.length, "resume")}, saved to your
          account.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button onClick={() => (empty ? loadSample() : setConfirm("sample"))}>
            {empty ? "Load the sample library" : "Replace with sample library"}
          </Button>
          <Button variant="danger" disabled={empty} onClick={() => setConfirm("delete")}>
            Delete library and resumes
          </Button>
        </div>
        <nav aria-label="Policies" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-rule pt-4 text-sm">
          <Link href={PRIVACY_PATH} className={policyLinkClass}>Privacy Policy</Link>
          <Link href={TERMS_PATH} className={policyLinkClass}>Terms of Service</Link>
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className={policyLinkClass}>Source code</a>
        </nav>
      </section>

      <ConfirmDialog
        open={confirm === "delete"}
        onClose={() => setConfirm(null)}
        title="Delete your library and resumes?"
        confirmLabel="Delete everything"
        danger
        onConfirm={() =>
          clearLibrary()
            .then(() => toast("Deleted your library and resumes"))
            .catch((e) => toast(errorMessage(e, "Couldn't delete them. Try again.")))
        }
      >
        <p>
          This deletes all {plural(state.items.length, "item")} in your library and all{" "}
          {plural(state.resumes.length, "resume")}. It can&apos;t be undone. Your account and contact details stay.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm === "sample"}
        onClose={() => setConfirm(null)}
        title="Replace everything with the sample library?"
        confirmLabel="Replace with sample"
        danger
        onConfirm={loadSample}
      >
        <p>
          This deletes all {plural(state.items.length, "item")} in your library and all{" "}
          {plural(state.resumes.length, "resume")}, then loads the sample ones. It can&apos;t be undone. Your name and
          contact details stay.
        </p>
      </ConfirmDialog>

      <div className="mt-8">
        <Button
          variant="ghost"
          onClick={() => signOut().catch(() => toast("Couldn't sign out. Check your connection and try again."))}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}

function ChangePassword() {
  const changePassword = useMutation(api.auth.changePassword);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pw.current) return setError("Enter your current password.");
    if (pw.next.length < DEFAULT_MIN_PASSWORD_LENGTH)
      return setError(`Use at least ${DEFAULT_MIN_PASSWORD_LENGTH} characters for the new password.`);
    setBusy(true);
    try {
      const result = await changePassword({ currentPassword: pw.current, newPassword: pw.next, signOutOtherSessions: true });
      if (result.success) {
        setError(undefined);
        setPw({ current: "", next: "" });
        toast("Changed your password. Other devices were signed out.");
        return;
      }
      const u = result.userError;
      switch (u.error) {
        case "INVALID_CREDENTIALS":
          return setError("Your current password isn't right.");
        case "RATE_LIMITED":
          return setError(`Too many tries. Wait ${Math.ceil(u.retryAfterMs / 60000)} min and try again.`);
        case "NOT_LOGGED_IN":
          return setError("You've been signed out. Sign in again to change your password.");
        case "PASSWORD_TOO_SHORT":
          return setError(`Use at least ${u.minimumLength} characters for the new password.`);
        case "PASSWORD_TOO_LONG":
          return setError(`Use at most ${u.maximumLength} characters for the new password.`);
        case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
          return setError("The new password can't start or end with a space.");
        case "PASSWORD_TOO_COMMON":
          return setError("That password is too common. Pick something harder to guess.");
        default:
          u satisfies never;
      }
    } catch {
      setError("Couldn't change your password. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate className="mt-6 grid gap-4 border-t border-rule pt-6 sm:grid-cols-2" onSubmit={submit}>
      <Field label="Current password">
        {(p) => (
          <input
            {...p}
            type="password"
            autoComplete="current-password"
            className="field"
            value={pw.current}
            onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))}
          />
        )}
      </Field>
      <Field label="New password" hint={`At least ${DEFAULT_MIN_PASSWORD_LENGTH} characters.`}>
        {(p) => (
          <input
            {...p}
            type="password"
            autoComplete="new-password"
            className="field"
            value={pw.next}
            onChange={(e) => setPw((s) => ({ ...s, next: e.target.value }))}
          />
        )}
      </Field>
      {error && (
        <p role="alert" className="text-sm text-red sm:col-span-2">
          {error}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Changing…" : "Change password"}
        </Button>
      </div>
    </form>
  );
}

/** Your plan and AI use this month, or the plans to choose from. */
function PlanSection({ billing }: { billing: Billing | null | undefined }) {
  const search = useSearchParams();
  const justPaid = search.get("checkout") === "done";
  const session = search.get("session");
  const { busy, checkout, manage } = useStripeLink();

  // Back from checkout: start the plan from it straight away, without waiting for Stripe's
  // webhook. Once is enough; if it can't, the webhook still will.
  const confirmed = useRef(false);
  const waiting = justPaid && !!session && billing !== undefined && !billing?.paying;
  useEffect(() => {
    if (!waiting || confirmed.current) return;
    confirmed.current = true;
    confirmCheckout(session!).catch(() => {});
  }, [waiting, session]);

  return (
    <section id="plan" aria-labelledby="plan-h" className="mt-6 scroll-mt-20 rounded-paper bg-sheet p-6 shadow-paper sm:p-8">
      <h2 id="plan-h" className="display-semi text-xl">
        Plan
      </h2>
      {billing?.unlimited ? (
        <p className="mt-2 text-sm">Unlimited AI on this account.</p>
      ) : billing?.paying ? (
        <>
          <p className="mt-2 text-sm">
            <span className="font-semibold">{billing.plan?.name ?? "Your plan"}</span>: {billing.runsPerMonth} AI applications a
            month.
          </p>
          <div className="mt-4">
            <div className="flex justify-between text-sm">
              <span>
                {billing.runsUsed} of {billing.runsPerMonth} used
              </span>
              <span className="text-ink-2">
                {billing.cancelAtPeriodEnd ? `Plan ends ${day(billing.billingDate)}` : `Starts again ${day(billing.billingDate)}`}
              </span>
            </div>
            <div
              role="meter"
              aria-label="AI applications used this month"
              aria-valuemin={0}
              aria-valuemax={billing.runsPerMonth}
              aria-valuenow={billing.runsUsed}
              className="mt-2 h-2 overflow-hidden rounded-full bg-desk-2"
            >
              <div
                className="h-full rounded-full bg-ink"
                style={{ width: `${Math.min(100, (billing.runsUsed / Math.max(1, billing.runsPerMonth)) * 100)}%` }}
              />
            </div>
          </div>
          {billing.status === "past_due" && (
            <p role="alert" className="mt-4 text-sm text-red">
              Stripe couldn&apos;t take the last payment. Update your card to keep using AI.
            </p>
          )}
          <div className="mt-5">
            <Button disabled={busy !== null} onClick={manage}>
              {busy === "portal" ? "Opening…" : "Manage subscription"}
            </Button>
            <p className="mt-2 text-sm text-ink-2">Change plan, update your card, see invoices or cancel, on Stripe.</p>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-ink-2">
            {justPaid
              ? "Thanks! Your plan starts as soon as Stripe confirms the payment, usually within a few seconds."
              : "Everything is free except AI. A plan lets AI choose what goes on each resume and write your cover letters."}
          </p>
          <PlanChoices busy={busy} onChoose={checkout} />
          {billing?.customer && (
            <Button variant="ghost" className="mt-3" disabled={busy !== null} onClick={manage}>
              Past invoices
            </Button>
          )}
        </>
      )}
      <p className="mt-5 border-t border-rule pt-4 text-xs text-ink-2">
        One AI application is &ldquo;Let AI choose&rdquo; for a job, with its cover letter. Rewriting either uses another.
        Reading the job post is free, and a run that fails doesn&apos;t count.{" "}
        <Link href={`${TERMS_PATH}#subscriptions`} className={policyLinkClass}>Subscription terms</Link>
      </p>
    </section>
  );
}
