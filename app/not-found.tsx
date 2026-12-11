import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ButtonLink } from "@/components/ui";
import { PRODUCT_PAGES } from "@/lib/site";

export const metadata: Metadata = { title: "Page not found" };

/** Any address that isn't a page: a way back, and the pages someone was most likely after. */
export default function NotFound() {
  return (
    <div className="min-h-dvh bg-desk">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28 lg:px-10">
        <h1 className="display max-w-[18ch] text-[2.4rem] leading-[1.05] sm:text-5xl">There&apos;s no page at this address.</h1>
        <p className="mt-5 max-w-[52ch] text-lg text-ink-2">
          The link may be old, or the address mistyped. Start from the home page, or try one of these:
        </p>
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
          {PRODUCT_PAGES.map((p) => (
            <li key={p.path}>
              <Link href={p.path} className="font-medium text-pen underline decoration-pen/45 underline-offset-4">{p.name}</Link>
            </li>
          ))}
        </ul>
        <ButtonLink href="/" variant="primary" size="lg" className="mt-10">Go to the home page</ButtonLink>
      </main>
      <SiteFooter />
    </div>
  );
}
