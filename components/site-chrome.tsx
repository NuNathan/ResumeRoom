import Link from "next/link";
import { operatorName } from "@/app/(policies)/policy-document";
import { PRIVACY, PRODUCT_PAGES, TERMS } from "@/lib/site";
import { LICENSE_URL, SOURCE_URL } from "./policy-links";
import { ButtonLink, Logo } from "./ui";

/* The header, footer and closing banner shared by the public pages. */

export function SiteHeader() {
  return (
    // The only sign-in and create-account buttons at the top: the header stays on screen as the page scrolls.
    <header className="sticky top-0 z-20 border-b border-rule bg-desk/90 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3 sm:px-8 sm:py-4 lg:px-10">
        <div className="flex items-center gap-8">
          <Link href="/" aria-label="Resume Room home" className="rounded-sm">
            <Logo />
          </Link>
          {/* Phones and tablets get these in the footer: the header has no room. */}
          <nav aria-label="Product" className="hidden items-center gap-1 lg:flex">
            {PRODUCT_PAGES.map((p) => (
              <Link key={p.path} href={p.path} className="rounded-control px-2.5 py-1.5 text-sm font-medium text-ink-2 hover:bg-ink/[0.06] hover:text-ink">
                {p.name === "Import a resume" ? "Import" : p.name}
              </Link>
            ))}
          </nav>
        </div>
        <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
          <ButtonLink href="/sign-in" variant="ghost" className="max-sm:px-3">Sign in</ButtonLink>
          {/* "Create account" doesn't fit beside the logo on narrow phones. */}
          <ButtonLink href="/create-account" variant="primary" className="max-sm:px-3">
            <span className="sm:hidden">Sign up</span>
            <span className="max-sm:hidden">Create account</span>
          </ButtonLink>
        </nav>
      </div>
    </header>
  );
}

/** The dark banner that ends a page with the one thing to do next. */
export function StartBanner({ title = "Start your library with the resume you already have." }: { title?: string }) {
  return (
    <section aria-labelledby="start-title" className="bg-ink text-white">
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 py-14 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-10">
        <h2 id="start-title" className="display-semi max-w-[24ch] text-3xl leading-tight sm:text-4xl">{title}</h2>
        <ButtonLink href="/create-account" variant="secondary" size="lg" className="border-transparent">
          Create a free account
        </ButtonLink>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto max-w-6xl px-5 py-10 text-sm text-ink-2 sm:px-8 lg:px-10">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <nav aria-label="Product pages" className="flex flex-wrap gap-x-5 gap-y-1">
          {PRODUCT_PAGES.map((p) => (
            <Link key={p.path} href={p.path} className="hover:text-ink">{p.name}</Link>
          ))}
        </nav>
        <nav aria-label="Policies" className="flex flex-wrap gap-x-5 gap-y-1">
          <Link href={PRIVACY.path} className="hover:text-ink">{PRIVACY.name}</Link>
          <Link href={TERMS.path} className="hover:text-ink">{TERMS.name}</Link>
          <a href={SOURCE_URL} className="hover:text-ink">Source code</a>
        </nav>
      </div>
      <p className="mt-6 border-t border-rule pt-6">
        © 2026 {operatorName}. The source code is available under the{" "}
        <a href={LICENSE_URL} className="underline decoration-ink-3/50 underline-offset-4 hover:text-ink">FSL-1.1-MIT license</a>.
      </p>
    </footer>
  );
}

/** The opening of a public page: its one heading and a sentence or two under it. */
export function PageIntro({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-12 pb-10 sm:px-8 sm:pt-16 lg:px-10">
      <h1 className="display max-w-[20ch] text-[2.4rem] leading-[1.05] sm:text-5xl lg:text-[3.4rem]">{title}</h1>
      <div className="mt-6 max-w-[58ch] space-y-3 text-lg text-ink-2">{children}</div>
    </div>
  );
}

/** Running text on the public pages: readable measure, the page's link style. */
export const prose =
  "max-w-[65ch] space-y-4 text-ink-2 [&_a]:font-medium [&_a]:text-pen [&_a]:underline [&_a]:decoration-pen/45 [&_a]:underline-offset-4 [&_h2]:pt-6 [&_h2]:font-bold [&_h2]:tracking-[-0.01em] [&_h2]:[font-variation-settings:'wdth'_112] [&_h2]:text-2xl [&_h2]:text-ink [&_h3]:pt-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-ink [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5";
