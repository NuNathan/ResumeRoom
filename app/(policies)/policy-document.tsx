import Link from "next/link";
import type { ReactNode } from "react";
import { LICENSE_URL, PRIVACY_PATH, SOURCE_URL, TERMS_PATH, policyLinkClass } from "@/components/policy-links";
// ui.tsx is a client module: its components can be rendered here, but its functions (cx) can't be called.
import { Logo } from "@/components/ui";

const policies = [
  { href: PRIVACY_PATH, title: "Privacy Policy" },
  { href: TERMS_PATH, title: "Terms of Service" },
] as const;

const updated = { date: "2026-12-10", label: "December 10, 2026" };

export type PolicySection = { id: string; title: string; content: ReactNode };

/**
 * A setting the policies can't do without: the terms are an agreement with a named operator, and
 * privacy law requires a way to reach them. A production build stops without it, so the pages
 * never go out with a blank; in development a visible placeholder stands in.
 */
function required(name: "LEGAL_OPERATOR_NAME" | "SUPPORT_EMAIL") {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${name} isn't set. The Privacy Policy and Terms of Service need it: set it in the Next.js environment.`);
  }
  return `[${name} not set]`;
}

/** Who operates Resume Room: the other party to the terms, and the privacy contact. */
export const operatorName = required("LEGAL_OPERATOR_NAME");

export function PolicyContact() {
  const email = required("SUPPORT_EMAIL");

  return (
    <p>
      Email <a className={policyLinkClass} href={`mailto:${email}`}>{email}</a>.
    </p>
  );
}

export function PolicyDocument({
  path,
  summary,
  sections,
}: {
  path: typeof PRIVACY_PATH | typeof TERMS_PATH;
  summary: string;
  sections: PolicySection[];
}) {
  const title = policies.find((policy) => policy.href === path)!.title;

  return (
    <div className="min-h-dvh bg-desk pb-12 sm:pb-20">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex min-h-17 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
          <Link href="/" aria-label="Resume Room home"><Logo /></Link>
          <Link href="/sign-in" className={policyLinkClass}>Sign in</Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-8 sm:pt-10 lg:px-10">
        <article aria-labelledby="policy-title" className="rounded-paper bg-sheet shadow-paper">
          <nav aria-label="Policies" className="flex flex-wrap gap-x-6 border-b border-rule px-6 sm:px-10 lg:px-14">
            {policies.map(({ href, title }) => (
              <Link
                key={href}
                href={href}
                aria-current={href === path ? "page" : undefined}
                className={`-mb-px border-b-2 py-4 text-sm font-semibold ${
                  href === path ? "border-pen text-pen" : "border-transparent text-ink-2 hover:text-ink"
                }`}
              >
                {title}
              </Link>
            ))}
          </nav>

          <div className="border-b border-rule px-6 py-9 sm:px-10 sm:py-12 lg:px-14">
            <h1 id="policy-title" className="display text-4xl sm:text-5xl">{title}</h1>
            <p className="mt-4 max-w-2xl text-lg text-ink-2">{summary}</p>
            <p className="mt-5 text-sm text-ink-2">
              Last updated <time dateTime={updated.date}>{updated.label}</time>
            </p>
          </div>

          <div className="grid lg:grid-cols-[15rem_minmax(0,1fr)]">
            <aside className="border-b border-rule bg-pen-wash/35 px-6 py-7 sm:px-10 lg:border-r lg:border-b-0 lg:px-7 lg:py-10">
              <nav aria-labelledby="policy-contents" className="lg:sticky lg:top-8">
                <h2 id="policy-contents" className="mb-3 text-sm font-semibold">On this page</h2>
                <ul className="grid gap-1.5 sm:max-lg:grid-cols-2">
                  {sections.map(({ id, title }) => (
                    <li key={id}>
                      <a href={`#${id}`} className="inline-block py-1 text-sm text-ink-2 underline-offset-4 hover:text-pen hover:underline">
                        {title}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            </aside>

            <div className="min-w-0 px-6 sm:px-10 lg:px-14">
              {sections.map(({ id, title, content }) => (
                <section key={id} aria-labelledby={id} className="border-b border-rule py-8 last:border-b-0 sm:py-9">
                  <h2 id={id} tabIndex={-1} className="display-semi scroll-mt-8 text-xl sm:text-2xl">{title}</h2>
                  <div className="mt-3 max-w-[65ch] space-y-3 wrap-anywhere text-base leading-relaxed text-ink-2">{content}</div>
                </section>
              ))}
            </div>
          </div>
        </article>
        <footer className="mt-6 px-2 text-center text-sm text-ink-2">
          © 2026 {operatorName}. Resume Room’s <a href={SOURCE_URL} className={policyLinkClass}>source code</a> is available under the{" "}
          <a href={LICENSE_URL} className={policyLinkClass}>FSL-1.1-MIT license</a>.
        </footer>
      </main>
    </div>
  );
}
