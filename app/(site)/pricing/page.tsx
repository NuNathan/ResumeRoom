import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, application, breadcrumbs, organization } from "@/components/json-ld";
import { PackTable } from "@/components/pack-table";
import { PageIntro, StartBanner } from "@/components/site-chrome";
import { policyLinkClass } from "@/components/policy-links";
import { pageMeta } from "@/lib/metadata";
import { COVER_LETTERS, HOME, IMPORT, PRICING, TEMPLATES, TERMS } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Pricing",
  description:
    "Resume Room is free for everything you do yourself. Pay once, only for AI: packs of 50, 100 or 200 AI applications that never expire. No subscription.",
  path: PRICING.path,
  image: "pricing",
});

const QUESTIONS: { q: string; a: React.ReactNode }[] = [
  {
    q: "What's free?",
    a: (
      <>
        Everything you do yourself: your library, <Link href={IMPORT.path} className={policyLinkClass}>importing</Link> a
        resume, picking what goes on each resume by hand, all <Link href={TEMPLATES.path} className={policyLinkClass}>three styles</Link>,
        the <Link href={COVER_LETTERS.path} className={policyLinkClass}>cover letter</Link> template and PDF downloads. There&apos;s
        no watermark, and it isn&apos;t a trial: it stays free.
      </>
    ),
  },
  {
    q: "What's an AI application?",
    a: "One AI application is the AI picking a resume for one job, with its cover letter. Writing another letter or picking again for the same job uses one more.",
  },
  {
    q: "Is it a subscription?",
    a: "No. You pay once for a pack. What you buy never expires, and a new pack adds to whatever you have left.",
  },
  {
    q: "What if an AI run fails?",
    a: "Runs that fail don't count: the application goes back to your balance.",
  },
  {
    q: "How do I pay?",
    a: "By card, through Stripe's secure checkout. Resume Room never sees your card number. Prices are in Canadian dollars; if your card is in another currency, your bank converts it.",
  },
];

export default function PricingPage() {
  return (
    <>
      <JsonLd data={[organization, application, breadcrumbs([HOME, PRICING].map((p) => ({ name: p.name, path: p.path })))]} />
      <PageIntro title="Free when you do it yourself. Pay once for AI.">
        <p>
          Everything you do by hand is free. If you want AI to read job posts, pick what goes on each resume and
          write its cover letter, buy a pack of AI applications, once, with no subscription.
        </p>
      </PageIntro>

      <section aria-label="Packs" className="mx-auto max-w-6xl px-5 pb-16 sm:px-8 lg:px-10">
        <div className="rounded-paper bg-sheet px-6 py-6 shadow-paper sm:px-10 sm:py-8">
          <PackTable />
        </div>
      </section>

      <section aria-labelledby="questions-title" className="border-t border-rule">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[1fr_1.6fr] lg:gap-16 lg:px-10">
          <h2 id="questions-title" className="display-semi text-4xl">Questions</h2>
          <dl className="divide-y divide-rule border-y border-rule">
            {QUESTIONS.map(({ q, a }) => (
              <div key={q} className="py-6">
                <dt className="text-lg font-semibold">{q}</dt>
                <dd className="mt-2 max-w-[60ch] text-ink-2">{a}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="mx-auto max-w-6xl px-5 pb-16 text-sm text-ink-2 sm:px-8 lg:px-10">
          Purchases are covered by the <Link href={TERMS.path} className={policyLinkClass}>Terms of Service</Link>.
        </p>
      </section>

      <StartBanner title="Start free. Buy AI applications only when you want them." />
    </>
  );
}
