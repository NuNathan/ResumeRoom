import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbs } from "@/components/json-ld";
import { ScaledSheet } from "@/components/resume-sheet";
import { PageIntro, StartBanner, prose } from "@/components/site-chrome";
import { pageMeta } from "@/lib/metadata";
import { COVER_LETTERS, HOME, PRICING, TEMPLATES } from "@/lib/site";
import type { Template } from "@/lib/types";
import { SAM_RESUME } from "../samples";

export const metadata: Metadata = pageMeta({
  title: "Resume templates: Classic, Modern and Compact",
  description:
    "Three clean, one-column resume templates, free to download as PDFs on US Letter or A4. Switch styles any time: your content stays the same.",
  path: TEMPLATES.path,
  image: "templates",
});

const STYLES: { id: Template; name: string; body: string }[] = [
  {
    id: "classic",
    name: "Classic",
    body: "Source Serif type, your name centered at the top, and section headings in capitals over a thin rule. The most traditional of the three, and at home in almost any field.",
  },
  {
    id: "modern",
    name: "Modern",
    body: "IBM Plex Sans, your name on the left, and section headings in navy in ordinary sentence case. The same structure as Classic with a cleaner, more current look.",
  },
  {
    id: "compact",
    name: "Compact",
    body: "IBM Plex Sans at a smaller size, with tighter spacing and margins. It fits the most on a page, for when you have a lot of relevant experience and a page limit to keep.",
  },
];

const SHARED = [
  {
    title: "One column, real text",
    body: "Every style reads top to bottom in a single column, and the PDF holds real text you can select and search. That's what applicant tracking systems read most reliably.",
  },
  {
    title: "Headings people expect",
    body: "Experience, Projects, Skills, Education: standard section names, in the order you choose. Drag a section to move it.",
  },
  {
    title: "Nothing split across pages",
    body: "A job or a degree never starts at the bottom of one page and ends on the next. If it doesn't fit, the whole entry moves.",
  },
  {
    title: "A page limit you set",
    body: "Choose one, two or three pages. The text size, line spacing and margins adjust within a sensible range to fill the pages well, or you can set them yourself.",
  },
  {
    title: "US Letter or A4",
    body: "Letter for Canada and the US, A4 for most other places. Change it any time and the pages lay themselves out again.",
  },
  {
    title: "A cover letter to match",
    body: "Each resume can have a cover letter, downloaded as its own one-page PDF in the same style.",
  },
];

export default function TemplatesPage() {
  return (
    <>
      <JsonLd data={breadcrumbs([HOME, TEMPLATES].map((p) => ({ name: p.name, path: p.path })))} />
      <PageIntro title="Resume templates: Classic, Modern and Compact">
        <p>
          Three clean, one-column styles, each free to download as a PDF. Your resume&apos;s content lives in your
          library, so switching styles changes only how it&apos;s set: nothing to copy across, nothing to retype.
        </p>
      </PageIntro>

      <section aria-label="The three styles" className="mx-auto max-w-6xl px-5 pb-16 sm:px-8 lg:px-10">
        <ul className="grid gap-12 md:grid-cols-3 md:gap-8">
          {STYLES.map((s) => (
            <li key={s.id}>
              {/* The same sample resume three times: kept out of search snippets. */}
              <div data-nosnippet className="mx-auto max-w-[22rem] shadow-paper md:max-w-none">
                <ScaledSheet doc={SAM_RESUME} template={s.id} paper="letter" clip />
              </div>
              <h2 className="display-semi mt-6 text-2xl">{s.name}</h2>
              <p className="mt-2 max-w-[44ch] text-ink-2">{s.body}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm text-ink-2">
          The sample is Sam Okafor&apos;s resume for a marketing lead job. Sam and every company on it are made up.
        </p>
      </section>

      <section aria-labelledby="shared-title" className="border-t border-rule bg-sheet">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
          <h2 id="shared-title" className="display-semi text-4xl">What every style has</h2>
          <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {SHARED.map((s) => (
              <div key={s.title}>
                <dt className="text-lg font-semibold">{s.title}</dt>
                <dd className="mt-1.5 text-ink-2">{s.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="free-title">
        <div className={`mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20 lg:px-10`}>
          <h2 id="free-title" className="display-semi text-4xl">Free, every style</h2>
          <div className={`mt-6 ${prose}`}>
            <p>
              All three styles, both paper sizes and unlimited PDF downloads are free, with no watermark. You only pay
              if you want AI to choose what goes on each resume and write its cover letter: see{" "}
              <Link href={PRICING.path}>pricing</Link>.
            </p>
            <p>
              Each resume&apos;s <Link href={COVER_LETTERS.path}>cover letter</Link> uses the same style.
            </p>
          </div>
        </div>
      </section>

      <StartBanner title="Pick a style once you've filled your library. You can change it any time." />
    </>
  );
}
