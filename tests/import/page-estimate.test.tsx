import { beforeAll, describe, expect, test } from "vitest";
import { ResumePdf } from "@/components/resume-pdf";
import { compose } from "@/lib/compose";
import { sampleState } from "@/lib/seed";
import type { Item, Template } from "@/lib/types";
import { resumeFit } from "@/convex/aiFit";
import { pagesFor, resumeLines, type LibraryItem } from "@/convex/aiPrompt";
import type { Id } from "@/convex/_generated/dataModel";
import { renderPdf } from "../helpers/pdf";
import { sizeAt } from "@/lib/size";

/*
 * The AI plans resumes in lines (convex/aiFit.ts), and the server checks its picks with
 * resumeLines and pagesFor to switch to Compact when that saves a page. Here those
 * estimates meet the real thing: the PDF the app renders, read back with pdf.js.
 */

beforeAll(() => {
  // The app's templates load their fonts from the site; in Node that's the public folder.
  (globalThis as { window?: unknown }).window = { location: { origin: `${process.cwd()}/public` } };
});

async function pdfPages(data: ArrayBuffer): Promise<number> {
  const m = await import("pdfjs-dist/legacy/build/pdf.mjs");
  m.GlobalWorkerOptions.workerSrc = `${process.cwd()}/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs`;
  return (await m.getDocument({ data: new Uint8Array(data) }).promise).numPages;
}

/** Older jobs with plain lines of varied length, to make resumes of every size. */
const WORDS = "built shipped designed led reduced improved the platform service pipeline customers latency by percent across teams using React TypeScript Go Postgres".split(" ");
const sentence = (n: number, seed: number) => Array.from({ length: n }, (_, i) => WORDS[(seed * 7 + i * 3) % WORDS.length]).join(" ");
const older: Item[] = Array.from({ length: 8 }, (_, k) => ({
  id: `x${k}`,
  kind: "experience",
  role: `Engineer ${k}`,
  org: `Company ${k}`,
  location: "Toronto, ON",
  start: `201${k}-01`,
  end: `201${k}-12`,
  tags: [],
  bullets: Array.from({ length: 4 }, (_, j) => ({ id: `x${k}b${j}`, text: sentence(14 + ((k + j) % 4) * 5, k + j) })),
})) as unknown as Item[];

describe("the page estimate agrees with the rendered PDF", () => {
  const base = sampleState();
  const all = [...base.items, ...older];
  // From a short page to four pages, including one that fits on one page only in Compact.
  test.each([6, 10, 14, 26, all.length].flatMap((n) => (["classic", "modern", "compact"] as Template[]).map((t) => [n, t] as const)))(
    "the first %i items in %s",
    async (n, template) => {
      const chosen = all.slice(0, n);
      const picks = Object.fromEntries(chosen.map((i) => [i.id, { by: "you" as const }]));
      const doc = compose({ ...base, items: all }, { picks });
      const real = await pdfPages(await renderPdf(<ResumePdf doc={doc} template={template} paper="letter" />));
      const fit = resumeFit(template, "letter");
      const lines = resumeLines(all as unknown as LibraryItem[], new Map(chosen.map((i) => [i.id as Id<"items">, undefined])), fit);
      expect(pagesFor(lines, fit)).toBe(real);
    },
    60_000,
  );

  // Fitting to the page moves the size between its tightest and loosest: the estimate follows.
  test.each([10, 14, 26].flatMap((n) => (["classic", "compact"] as Template[]).flatMap((t) => [-1, 1].map((d) => [n, t, d] as const))))(
    "the first %i items in %s at fitting density %i",
    async (n, template, density) => {
      const size = sizeAt(density);
      const chosen = all.slice(0, n);
      const picks = Object.fromEntries(chosen.map((i) => [i.id, { by: "you" as const }]));
      const doc = compose({ ...base, items: all }, { picks });
      const real = await pdfPages(await renderPdf(<ResumePdf doc={doc} template={template} paper="letter" size={size} />));
      const fit = resumeFit(template, "letter", size);
      const lines = resumeLines(all as unknown as LibraryItem[], new Map(chosen.map((i) => [i.id as Id<"items">, undefined])), fit);
      expect(pagesFor(lines, fit)).toBe(real);
    },
    60_000,
  );

  test("the case that started this: two pages in Classic, one in Compact", async () => {
    const chosen = all.slice(0, 26);
    const map = new Map(chosen.map((i) => [i.id as Id<"items">, undefined]));
    const lines = (t: Template) => resumeLines(all as unknown as LibraryItem[], map, resumeFit(t, "letter"));
    expect(pagesFor(lines("classic"), resumeFit("classic", "letter"))).toBe(2);
    expect(pagesFor(lines("compact"), resumeFit("compact", "letter"))).toBe(1);
  });
});
