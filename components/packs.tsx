"use client";

import { useContext, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AppContext, errorMessage, startCheckout, usePacks } from "@/lib/store";
import type { Billing } from "@/lib/types";
import { plural } from "@/lib/format";
import { TERMS_PATH, policyLinkClass } from "./policy-links";
import { Button, Dialog, toast } from "./ui";

/** Where the packs are, on the account page. */
export const PACKS_HREF = "/account#ai";

/** Where the terms say how buying works. */
export const PURCHASE_TERMS_HREF = `${TERMS_PATH}#purchases`;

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

/** "50 AI applications", "1 AI application". */
export const applications = (n: number) => plural(n, "AI application");

/** Leave for Stripe's checkout; while it opens, `busy` names the pack that was clicked. */
export function useCheckout() {
  const [busy, setBusy] = useState<string | null>(null);
  async function buy(pack: string) {
    setBusy(pack);
    try {
      await startCheckout(pack); // leaves the page
    } catch (e) {
      toast(errorMessage(e, "Couldn't start the checkout. Try again."));
      setBusy(null);
    }
  }
  return { busy, buy };
}

/** The packs side by side, each a click from Stripe's checkout. */
export function PackChoices({ busy, onChoose }: { busy: string | null; onChoose: (pack: string) => void }) {
  const packs = usePacks();
  if (packs === undefined) return <div className="mt-5 h-32 rounded-control bg-desk-2/70" aria-busy="true" />;
  if (!packs.some((p) => p.ready)) return <p className="mt-5 text-sm">AI applications aren&apos;t on sale yet.</p>;
  return (
    <ul className="mt-5 grid gap-3 sm:grid-cols-3">
      {packs.map((p) => (
        <li key={p.key} className="flex flex-col rounded-control border border-rule p-4">
          <h3 className="font-semibold">{p.name}</h3>
          <p className="mt-1 text-2xl font-semibold">{price(p.priceCents, p.currency)}</p>
          <p className="mt-1 flex-1 text-sm text-ink-2">{applications(p.credits)}, paid once</p>
          <Button className="mt-4" disabled={!p.ready || busy !== null} onClick={() => onChoose(p.key)}>
            {busy === p.key ? "Opening…" : `Buy ${p.name}`}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** How buying works, in a line, under the packs. */
export function PackTerms({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      One AI application is &ldquo;Let AI choose&rdquo; for a job, with its cover letter. You pay once through Stripe: no
      subscription, and what you buy never expires.{" "}
      <Link href={PURCHASE_TERMS_HREF} onClick={onNavigate} className={policyLinkClass}>Purchase terms</Link>
    </>
  );
}

/* ------------------------------------------------- the window AI opens when there's none to use */

let open = false;
const listeners = new Set<() => void>();
const setOpen = (next: boolean) => {
  open = next;
  listeners.forEach((l) => l());
};

/** Open the packs window: AI was asked for by someone with no AI applications left. */
export function showPacks() {
  setOpen(true);
}

/**
 * The packs window. Shown by `showPacks`; mounted once, in the app shell, outside the pages'
 * loading boundaries. So it reads the account straight from the context rather than through
 * useApp, which waits for the data and can't render on the server.
 */
export function PacksDialog() {
  const shown = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
    () => false,
  );
  const billing = useContext(AppContext)?.state?.account.billing;
  const { busy, buy } = useCheckout();
  const close = () => setOpen(false);
  const boughtBefore = (billing?.creditsBought ?? 0) > 0;

  return (
    <Dialog
      open={shown}
      onClose={close}
      width="44rem"
      title={boughtBefore ? "You're out of AI applications" : "AI is pay as you go"}
      description={
        boughtBefore
          ? "Buy another pack to keep using AI. Everything else keeps working: you can still choose what goes on your resumes yourself."
          : "Everything else in Resume Room is free. Buy AI applications to let AI read the job, choose what goes on your resume and write your cover letter."
      }
      footer={
        <Button variant="ghost" onClick={close}>
          Not now
        </Button>
      }
    >
      <PackChoices busy={busy} onChoose={buy} />
      <p className="mt-4 text-xs text-ink-2">
        <PackTerms onNavigate={close} />
      </p>
    </Dialog>
  );
}

/* ------------------------------------------------- next to the AI buttons */

/** "12 AI applications left", or that AI needs buying. Nothing while loading. */
export function PackNote({ billing }: { billing: Billing | null | undefined }) {
  if (billing === undefined || billing?.unlimited) return null;
  const left = billing?.credits ?? 0;
  if (left > 0) return <p className="basis-full text-sm text-ink-2">{applications(left)} left.</p>;
  const buyMore = (label: string) => (
    <button type="button" onClick={showPacks} className="font-semibold text-ink underline underline-offset-2">
      {label}
    </button>
  );
  return (
    <p className="basis-full text-sm text-ink-2">
      {(billing?.creditsBought ?? 0) > 0 ? <>No AI applications left. {buyMore("Buy more")}</> : <>AI is pay as you go. {buyMore("See prices")}</>}
    </p>
  );
}
