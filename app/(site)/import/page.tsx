import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbs } from "@/components/json-ld";
import { PageIntro, StartBanner, prose } from "@/components/site-chrome";
import { pageMeta } from "@/lib/metadata";
import { HOME, IMPORT, TEMPLATES } from "@/lib/site";
import { StepLibrary } from "../home-visuals";

export const metadata: Metadata = pageMeta({
  title: "Import your resume from PDF or Word",
  description:
    "Turn the resume you already have into a reusable library of jobs, projects, skills and bullet points. Your PDF or Word file is read in your browser and never uploaded.",
  path: IMPORT.path,
  image: "import",
});

export default function ImportPage() {
  return (
    <>
      <JsonLd data={breadcrumbs([HOME, IMPORT].map((p) => ({ name: p.name, path: p.path })))} />
      <PageIntro title="Import your resume from PDF or Word">
        <p>
          Already have a resume? Import it, and Resume Room sorts it into your library: each job, project, degree
          and skill as its own item, with its bullet points, ready to reuse on every resume after this one.
        </p>
      </PageIntro>

      <section aria-label="How importing works" className="mx-auto max-w-6xl px-5 pb-16 sm:px-8 lg:px-10">
        <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
          <div className={prose}>
            <h2>Read on your device, never uploaded</h2>
            <p>
              Your file is opened and read in your browser. It isn&apos;t sent to our servers or to any AI. Only the
              items you choose to add are saved, to your library, where you can edit or delete them.
            </p>

            <h2>No AI involved</h2>
            <p>
              Importing works by reading the layout of the file: its headings, dates, and lines that start with a
              bullet. It&apos;s free, it works the same way every time, and it never rewords anything.
            </p>

            <h2>Check it over before anything is added</h2>
            <p>
              You see everything that was found, grouped into jobs, projects, education and skills, each with a
              checkbox. Untick what you don&apos;t want. Your name, email and phone fill in only the fields
              you&apos;ve left empty, so nothing you&apos;ve already set changes.
            </p>

            <h2>Import every old resume</h2>
            <p>
              Have a few versions, each written for a different kind of job? Import each one. Anything already in
              your library is flagged and left unticked, so you don&apos;t get duplicates, and the library ends up
              with the best of all of them.
            </p>

            <h2>What it can read</h2>
            <ul>
              <li>PDF files that contain real text, which is any PDF saved or exported from a word processor.</li>
              <li>Word documents (.docx). Save an older .doc file as .docx first.</li>
              <li>Plain text files, or text you paste in.</li>
            </ul>
            <p>
              Files can be up to 10 MB. A scan or a photo of a printed resume has no text to read, so it can&apos;t be
              imported: paste the text in instead, or add the items by hand.
            </p>

            <h2>After the import</h2>
            <p>
              Everything you added is in your library. From there, make a resume for each job by highlighting what
              fits, choose one of the <Link href={TEMPLATES.path}>three styles</Link>, and download the PDF.
            </p>
          </div>

          <div data-nosnippet className="lg:sticky lg:top-28">
            <StepLibrary />
          </div>
        </div>
      </section>

      <StartBanner title="Start your library with the resume you already have." />
    </>
  );
}
