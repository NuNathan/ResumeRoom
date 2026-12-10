"use client";

import { useContext, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AppContext, errorMessage, openBillingPortal, startCheckout, usePlans } from "@/lib/store";
import type { Billing } from "@/lib/types";
import { TERMS_PATH, policyLinkClass } from "./policy-links";
import { Button, Dialog, buttonClass, toast } from "./ui";

/** Where the plans are, on the account page. */
export const PLANS_HREF = "/account#plan";

/** "$5 CAD", from cents. */
export function price(cents: number, currency: string) {
  const amount = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: currency.toUpperCase(),
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
  return `${amount} ${currency.toUpperCase()}`;
}

/** "January 9". */
export const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "long", day: "numeric" });

/** Leave for Stripe (checkout or the subscription page); while it opens, `busy` names what was clicked. */
export function useStripeLink() {
  const [busy, setBusy] = useState<string | null>(null);
  async function go(key: string, start: () => Promise<void>, fallback: string) {
    setBusy(key);
    try {
      await start(); // leaves the page
    } catch (e) {
      toast(errorMessage(e, fallback));
      setBusy(null);
    }
  }
  return {
    busy,
    checkout: (plan: string) => go(plan, () => startCheckout(plan), "Couldn't start the checkout. Try again."),
    manage: () => go("portal", openBillingPortal, "Couldn't open your subscription. Try again."),
  };
}

/** The plans side by side, each a click from Stripe's checkout. */
export function PlanChoices({ busy, onChoose }: { busy: string | null; onChoose: (plan: string) => void }) {
  const plans = usePlans();
  if (plans === undefined) return <div className="mt-5 h-32 rounded-control bg-desk-2/70" aria-busy="true" />;
  if (!plans.some((p) => p.ready)) return <p className="mt-5 text-sm">Plans aren&apos;t available yet.</p>;
  return (
    <ul className="mt-5 grid gap-3 sm:grid-cols-3">
      {plans.map((p) => (
        <li key={p.key} className="flex flex-col rounded-control border border-rule p-4">
          <h3 className="font-semibold">{p.name}</h3>
          <p className="mt-1 text-2xl font-semibold">
            {price(p.priceCents, p.currency)}
            <span className="text-sm font-normal text-ink-2"> a month</span>
          </p>
          <p className="mt-1 flex-1 text-sm text-ink-2">{p.runsPerMonth} AI applications a month</p>
          <Button className="mt-4" disabled={!p.ready || busy !== null} onClick={() => onChoose(p.key)}>
            {busy === p.key ? "Opening…" : `Choose ${p.name}`}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------- the window AI opens without a plan */

let open = false;
const listeners = new Set<() => void>();
const setOpen = (next: boolean) => {
  open = next;
  listeners.forEach((l) => l());
};

/** Open the plans window: AI was asked for without a plan, or with none left this month. */
export function showPlans() {
  setOpen(true);
}

/**
 * The plans window. Shown by `showPlans`; mounted once, in the app shell, outside the pages'
 * loading boundaries. So it reads the account straight from the context rather than through
 * useApp, which waits for the data and can't render on the server.
 */
export function PlansDialog() {
  const shown = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
    () => false,
  );
  const billing = useContext(AppContext)?.state?.account.billing;
  const { busy, checkout, manage } = useStripeLink();
  const close = () => setOpen(false);
  const usedUp = !!billing?.paying && !billing.unlimited;

  return (
    <Dialog
      open={shown}
      onClose={close}
      width={usedUp ? "30rem" : "44rem"}
      title={usedUp ? "You've used this month's AI applications" : "AI is part of a plan"}
      description={
        usedUp
          ? `All ${billing.runsPerMonth} in your ${billing.plan ? `${billing.plan.name} ` : ""}plan are used. They start again on ${day(billing.billingDate)}.`
          : "Everything else in Resume Room is free. A plan lets AI read the job, choose what goes on your resume and write your cover letter."
      }
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Not now
          </Button>
          {usedUp ? (
            billing.customer && (
              <Button variant="primary" disabled={busy !== null} onClick={manage}>
                {busy === "portal" ? "Opening…" : "Move to a bigger plan"}
              </Button>
            )
          ) : (
            <Link href={PLANS_HREF} onClick={close} className={buttonClass("secondary")}>
              Compare on your account page
            </Link>
          )}
        </>
      }
    >
      {usedUp ? (
        <p className="text-sm text-ink-2">Everything else keeps working: you can still choose what goes on your resumes yourself.</p>
      ) : (
        <>
          <PlanChoices busy={busy} onChoose={checkout} />
          <p className="mt-4 text-xs text-ink-2">
            One AI application is &ldquo;Let AI choose&rdquo; for a job, with its cover letter. Plans renew monthly through
            Stripe and you can cancel anytime.{" "}
            <Link href={`${TERMS_PATH}#subscriptions`} onClick={close} className={policyLinkClass}>Subscription terms</Link>
          </p>
        </>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------- next to the AI buttons */

/** "12 of 50 AI applications left this month", or that AI needs a plan. Nothing while loading. */
export function PlanNote({ billing }: { billing: Billing | null | undefined }) {
  if (billing === undefined || billing?.unlimited) return null;
  const seePlans = (
    <button type="button" onClick={showPlans} className="font-semibold text-ink underline underline-offset-2">
      See plans
    </button>
  );
  if (!billing?.paying)
    return <p className="basis-full text-sm text-ink-2">AI is part of a plan. {seePlans}</p>;
  const left = Math.max(0, billing.runsPerMonth - billing.runsUsed);
  return (
    <p className="basis-full text-sm text-ink-2">
      {left === 0 ? <>No AI applications left this month. {seePlans}</> : `${left} of ${billing.runsPerMonth} AI applications left this month.`}
    </p>
  );
}
