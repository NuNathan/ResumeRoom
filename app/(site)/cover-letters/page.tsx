import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbs } from "@/components/json-ld";
import { ScaledSheet } from "@/components/resume-sheet";
import { PageIntro, StartBanner, prose } from "@/components/site-chrome";
import { pageMeta } from "@/lib/metadata";
import { COVER_LETTERS, HOME, PRICING, TEMPLATES } from "@/lib/site";
import { SAM_LETTER } from "../samples";

export const metadata: Metadata = pageMeta({
  title: "Cover letters that match your resume",
  description:
    "Write a one-page cover letter for each job in the same style as its resume: start from a free fill-in template, or have AI draft it from your library and the job post.",
  path: COVER_LETTERS.path,
  image: "cover-letters",
});

export default function CoverLettersPage() {
  return (
    <>
      <JsonLd data={breadcrumbs([HOME, COVER_LETTERS].map((p) => ({ name: p.name, path: p.path })))} />
      <PageIntro title="Cover letters that match your resume">
        <p>
          Every resume in Resume Room is one job application, and each can have its own cover letter: set in the same
          style as the resume and downloaded as a one-page PDF.
        </p>
      </PageIntro>

      <section aria-label="How it works" className="mx-auto max-w-6xl px-5 pb-16 sm:px-8 lg:px-10">
        <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-16">
          <div className={prose}>
            <h2>Start from a template, free</h2>
            <p>
              The template builds a first draft from the job and what you picked for its resume: who it&apos;s to, an
              opening that names the role, a paragraph on your most recent job, and the skills you picked that the post
              mentions. Anything only you can say is left in{" "}
              <strong>[brackets]</strong>, so you can see at a glance what still needs writing.
            </p>

            <h2>Or have AI draft it</h2>
            <p>
              Paste the link to the job post and AI reads it, looks up what&apos;s public about the company, and drafts
              a letter from your library. It writes only from those three things: your library, the job post and the
              company&apos;s public information. It won&apos;t invent experience you don&apos;t have, and the letter is
              written to fit on one page.
            </p>
            <p>
              A letter drafted with the resume it goes with is part of that one AI application. Writing another letter
              later uses one more. See <Link href={PRICING.path}>pricing</Link>.
            </p>

            <h2>Edit every word</h2>
            <p>
              Whichever way it starts, the letter is yours to change: who it&apos;s addressed to, the greeting, every
              paragraph and the closing. The date prints as the day you download it.
            </p>

            <h2>The same style as the resume</h2>
            <p>
              The letter uses the resume&apos;s style and paper size, with the same name and contact details at the
              top. Change the resume to <Link href={TEMPLATES.path}>Classic, Modern or Compact</Link> and the letter
              follows.
            </p>
          </div>

          <figure className="lg:sticky lg:top-28">
            <div data-nosnippet className="mx-auto max-w-[26rem] shadow-float">
              <ScaledSheet letter={SAM_LETTER} template="classic" paper="letter" clip />
            </div>
            <figcaption className="mt-4 text-sm text-ink-2">
              Sam&apos;s letter for a marketing lead job, in the Classic style. Sam and the companies are made up.
            </figcaption>
          </figure>
        </div>
      </section>

      <StartBanner title="Write the resume and its cover letter in one place." />
    </>
  );
}
