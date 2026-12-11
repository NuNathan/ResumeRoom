import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, application, organization, website } from "@/components/json-ld";
import { PackTable } from "@/components/pack-table";
import { PRIVACY_PATH, policyLinkClass } from "@/components/policy-links";
import { StartBanner } from "@/components/site-chrome";
import { pageMeta } from "@/lib/metadata";
import { IMPORT, PRICING, SITE_DESCRIPTION, TEMPLATES } from "@/lib/site";
import { HomeDemo } from "./home-demo";
import { GoogleShares, StepDownload, StepLibrary, StepPick, WordForWord } from "./home-visuals";

// The public home page. Signed-in people never see it: the proxy sends them to their library.

export const metadata: Metadata = pageMeta({
  title: "Resume Room: tailor your resume to every job, free",
  absoluteTitle: true,
  description: SITE_DESCRIPTION,
  path: "/",
});

const STEPS = [
  {
    picture: <StepLibrary />,
    title: "Put everything in your library",
    body: "Add every job, project, skill and degree, with every bullet point you might ever use. Already have a resume? Import the PDF or Word file. It's read in your browser and never uploaded.",
    more: { href: IMPORT.path, label: "How importing works" },
  },
  {
    picture: <StepPick />,
    title: "Pick what fits the job",
    body: "Highlight what you want on this resume yourself. Or paste the link to the job post: AI reads it, looks up the company and highlights your best matches, and you change whatever you like.",
  },
  {
    picture: <StepDownload />,
    title: "Download the PDF",
    body: "Choose Classic, Modern or Compact, on US Letter or A4, and set a page limit. Nothing gets split across two pages. Add a cover letter in the same style.",
    more: { href: TEMPLATES.path, label: "See the three styles" },
  },
];

export default function Home() {
  return (
    <>
      <JsonLd data={[organization, website, application]} />
      {/* The idea, then the idea working. */}
      <section aria-labelledby="home-title" className="mx-auto max-w-6xl px-5 pt-10 pb-20 sm:px-8 sm:pt-14 lg:px-10">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-end lg:gap-12">
          <h1 id="home-title" className="display max-w-[15ch] text-[2.6rem] leading-[1.02] sm:text-5xl lg:text-[3.6rem] xl:text-[4rem]">
            Write it all down once. Send the right parts every time.
          </h1>
          <div>
            <p className="mt-6 max-w-[52ch] text-lg text-ink-2 lg:mt-0">
              Resume Room keeps every job, project and skill you&apos;ve had in one library. For each application,
              pick what fits, or let AI pick from the job post, then download a resume and cover letter as PDFs.
            </p>
          </div>
        </div>

        <div className="mt-14 sm:mt-16">
          <HomeDemo />
        </div>
      </section>

      {/* How it works: a real sequence, so it's numbered. */}
      <section aria-labelledby="how-title" className="border-t border-rule">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
          <h2 id="how-title" className="display-semi text-4xl">How it works</h2>
          <ol className="mt-10 grid gap-14 md:grid-cols-3 md:gap-8">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <div className="max-w-[24rem]">{s.picture}</div>
                <div className="mt-8 border-t-2 border-ink pt-4">
                  <p className="display text-5xl text-pen" aria-hidden="true">{i + 1}</p>
                  <h3 className="mt-3 text-xl font-semibold">{s.title}</h3>
                  <p className="mt-2 max-w-[44ch] text-ink-2">{s.body}</p>
                  {s.more && (
                    <p className="mt-3">
                      <Link href={s.more.href} className={policyLinkClass}>{s.more.label}</Link>
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* What makes the AI different. */}
      <section aria-labelledby="ai-title" className="bg-sheet">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:px-10">
          <h2 id="ai-title" className="display max-w-[18ch] text-4xl sm:text-5xl">
            The AI chooses from what you wrote. It never rewrites it.
          </h2>
          <div className="space-y-4 text-lg text-ink-2 lg:pt-2">
            <p>
              Every line on a resume the AI picks is a line from your library, word for word. So nothing ends up on
              it that you didn&apos;t write, and fixing a typo once fixes it everywhere.
            </p>
            <p>
              Cover letters are drafted only from your library, the job post and what&apos;s public about the
              company, and you can edit every word before you download.
            </p>
            <p>
              The AI works only with text: it reads job posts, picks resume content and drafts cover letters. It
              never creates or edits images, and Resume Room never uses Google APIs or Google user data to create
              AI-generated intimate imagery of anyone (non-consensual intimate imagery, or NCII).
            </p>
          </div>
          <div className="mt-4 lg:col-span-2 lg:mt-0">
            <WordForWord />
          </div>
        </div>
      </section>

      {/* Prices. */}
      <section aria-labelledby="price-title" className="border-b border-rule">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2 lg:gap-16 lg:px-10">
          <div>
            <h2 id="price-title" className="display-semi text-4xl">Free when you do it yourself</h2>
            <p className="mt-5 max-w-[50ch] text-ink-2">
              Your library, importing, picking by hand, every resume style, the cover letter template and PDF
              downloads are all free. Pay only if you want AI to do the picking and writing.
            </p>
            <p className="mt-4 max-w-[50ch] text-ink-2">
              One AI application is the AI picking a resume for one job, with its cover letter. Writing another letter
              or picking again uses one more. Runs that fail don&apos;t count. You pay once, with no subscription, and
              what you buy never expires.
            </p>
            <p className="mt-4">
              <Link href={PRICING.path} className={policyLinkClass}>Pricing in detail</Link>
            </p>
          </div>
          <PackTable className="self-start" />
        </div>
      </section>

      {/* What's kept, and why: also what Google asks a sign-in page to say. */}
      <section aria-labelledby="data-title">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2 lg:gap-16 lg:px-10">
          <div>
            <h2 id="data-title" className="display-semi text-4xl">What we keep, and why</h2>
            <div className="mt-8">
              <GoogleShares />
            </div>
          </div>
          <div className="space-y-4 text-ink-2">
            <p>
              Your library, resumes and cover letters are stored with your account so you can come back to them. You
              can delete your library and resumes from your account page at any time.
            </p>
            <p>
              You can sign up with an email and password, or continue with Google. With Google, Resume Room receives
              only your name, email address and Google account ID. It uses them to sign you in and to start your
              profile, and it can&apos;t see your Gmail, Drive or anything else in your Google account.
            </p>
            <p>We don&apos;t sell your information, show ads, or let AI companies train on what you write.</p>
            <p>
              <Link href={PRIVACY_PATH} className={policyLinkClass}>Read the privacy policy</Link>
            </p>
          </div>
        </div>
      </section>

      <StartBanner />
    </>
  );
}
