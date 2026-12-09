import { beforeAll, describe, expect, test } from "vitest";
import { ResumePdf } from "@/components/resume-pdf";
import { compose } from "@/lib/compose";
import { ImportError, linesFromFile } from "@/lib/import/extract";
import { parseResume } from "@/lib/import/parse";
import { itemTitle } from "@/lib/kinds";
import { sampleState } from "@/lib/seed";
import type { Item, Paper, Template } from "@/lib/types";
import { importPdf, readPdf, renderPdf } from "../helpers/pdf";
import { employerFirst, sidebar, twoPages } from "./fixtures/layouts";

beforeAll(() => {
  // The app's templates load their fonts from the site; in Node that's the public folder.
  (globalThis as { window?: unknown }).window = { location: { origin: `${process.cwd()}/public` } };
});

/** The fields a resume shows, so we can compare what went out with what came back. */
const SHOWN: Record<string, string[]> = {
  experience: ["role", "org", "location", "start", "end"],
  volunteering: ["role", "org", "location", "start", "end"],
  education: ["degree", "school", "location", "start", "end"],
  project: ["name", "subtitle", "start"],
  skill: ["name", "group"],
  certification: ["name", "issuer", "date"],
  achievement: ["title", "issuer", "date", "detail"],
};
const shown = (i: Item) => {
  const out: Record<string, unknown> = { kind: i.kind };
  for (const f of SHOWN[i.kind] ?? []) out[f] = (i as Record<string, unknown>)[f];
  if ("bullets" in i) out.bullets = i.bullets.map((b) => b.text);
  return out;
};

describe("a resume made by this app comes back as the same library", () => {
  const state = sampleState();
  const doc = compose(state, { picks: Object.fromEntries(state.items.map((i) => [i.id, { by: "you" as const }])) });
  const printed = state.items.filter((i) => i.kind !== "summary" && i.kind !== "link");

  test.each<[Template, Paper]>([
    ["classic", "letter"],
    ["modern", "letter"],
    ["compact", "letter"],
    ["classic", "a4"],
  ])("%s template on %s paper", async (template, paper) => {
    const { items, contact } = await importPdf(<ResumePdf doc={doc} template={template} paper={paper} />);

    expect(contact).toEqual({ name: "Jordan Reyes", headline: "Frontend engineer", email: "jordan.reyes@example.com", phone: "(503) 555-0148", location: "Portland, OR" });
    expect(items.find((i) => i.kind === "summary")).toMatchObject({ text: expect.stringMatching(/^Frontend engineer with seven years/) });

    const back = new Map(items.map((i) => [`${i.kind}:${itemTitle(i).toLowerCase()}`, i]));
    const mismatches = printed.flatMap((orig): unknown[] => {
      const got = back.get(`${orig.kind}:${itemTitle(orig).toLowerCase()}`);
      // Two the page can't tell apart: an award with a comma in its title and no issuer.
      if (orig.kind === "achievement" && orig.title === "First place, Civic Hack PDX") return [];
      if (!got) return [`missing ${orig.kind} ${itemTitle(orig)}`];
      return JSON.stringify(shown(got)) === JSON.stringify(shown(orig)) ? [] : [{ want: shown(orig), got: shown(got) }];
    });
    expect(mismatches).toEqual([]);

    const urls = items.filter((i) => i.kind === "link").map((i) => i.kind === "link" && i.url);
    expect(urls).toEqual(["https://jreyes.dev", "https://github.com/jreyes", "https://linkedin.com/in/jordanreyes"]);
  });
});

describe("resumes from other tools", () => {
  test("a two-column layout with a sidebar is read column by column", async () => {
    const { items, contact } = await importPdf(sidebar);
    expect(contact).toEqual({ name: "Priya Raman", headline: "Marketing Manager", email: "priya.raman@example.com", phone: "+44 20 7946 0958", location: "London, UK" });
    const jobs = items.filter((i) => i.kind === "experience");
    expect(jobs.map(shown)).toEqual([
      {
        kind: "experience",
        role: "Marketing Manager",
        org: "Monzo Business",
        location: "London",
        start: "2020-03",
        end: null,
        bullets: [
          "Grew qualified pipeline from paid channels by 140% in two years while holding cost per lead flat",
          "Launched lifecycle email program reaching 300k small businesses",
        ],
      },
      {
        kind: "experience",
        role: "Senior Marketing Executive",
        org: "Xero",
        location: "London",
        start: "2015-09",
        end: "2020-02",
        bullets: ["Ran 30+ webinars a year with an average of 600 attendees", "Rebuilt the partner newsletter, lifting click rate from 2% to 6%"],
      },
    ]);
    expect(items.filter((i) => i.kind === "education").map((i) => itemTitle(i))).toEqual(["MSc Marketing, University of Leeds", "BA English Literature, University of York"]);
    expect(items.filter((i) => i.kind === "skill")).toHaveLength(9);
    expect(items.find((i) => i.kind === "volunteering")).toMatchObject({ role: "Trustee", org: "Code Club Lambeth", start: "2019", end: null });
    expect(items.find((i) => i.kind === "summary")).toMatchObject({ text: expect.stringMatching(/^Marketing manager with eight years/) });
  });

  test("employer first, roles under it, bullets drawn as shapes", async () => {
    const { items, contact } = await importPdf(employerFirst);
    expect(contact).toMatchObject({ name: "Marcus Bell", email: "marcus.bell@example.com", phone: "(720) 555-0112", location: "Denver, CO 80203" });
    expect(items.filter((i) => i.kind === "experience").map(shown)).toEqual([
      {
        kind: "experience",
        role: "Charge Nurse, Emergency Department",
        org: "Riverside Medical Center",
        location: "Denver, CO",
        start: "2019-05",
        end: null,
        bullets: [
          "Supervise a team of 12 nurses per shift in a 40-bed emergency department that sees 65,000 visits a year",
          "Cut average door-to-provider time from 31 to 18 minutes by redesigning triage",
        ],
      },
      { kind: "experience", role: "Registered Nurse", org: "Riverside Medical Center", location: undefined, start: "2016-06", end: "2019-04", bullets: ["Precepted 15 new graduate nurses"] },
      {
        kind: "experience",
        role: "Registered Nurse, Med-Surg",
        org: "St. Anthony Hospital",
        location: "Lakewood, CO",
        start: "2014-08",
        end: "2016-05",
        bullets: ["Cared for 5–6 patients per shift on a 32-bed unit"],
      },
    ]);
    expect(items.filter((i) => i.kind === "certification").map((i) => i.kind === "certification" && [i.name, i.issuer, i.date])).toEqual([
      ["Registered Nurse", "Colorado Board of Nursing", "2014"],
      ["Certified Emergency Nurse (CEN)", "BCEN", "2018"],
      ["ACLS", "American Heart Association", "2023"],
    ]);
    expect(items.find((i) => i.kind === "education")).toMatchObject({ degree: "Bachelor of Science in Nursing", school: "University of Colorado", end: "2014" });
  });

  test("a resume over two pages loses its page numbers, not its jobs", async () => {
    const lines = await readPdf(await renderPdf(twoPages(18)));
    expect(lines.some((l) => /^Page \d/.test(l.text))).toBe(false);
    const { items } = parseResume(lines);
    const jobs = items.filter((i) => i.kind === "experience");
    expect(jobs).toHaveLength(18);
    for (const [n, job] of jobs.entries()) {
      expect(job).toMatchObject({ role: `Engineer ${n + 1}`, org: `Company ${n + 1}`, start: String(2000 + n) });
      expect("bullets" in job && job.bullets).toHaveLength(2);
    }
  });
});

describe("files the importer can't use", () => {
  const blankPdf = new TextEncoder().encode(
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  );

  test("a PDF with no text (a scan) says to paste the text instead", async () => {
    await expect(readPdf(blankPdf.buffer)).rejects.toThrow(/no text we can read/);
  });

  test("a damaged PDF says so", async () => {
    await expect(readPdf(new TextEncoder().encode("%PDF-1.4 garbage").buffer)).rejects.toBeInstanceOf(ImportError);
  });

  test.each([
    ["old.doc", /can't read DOC files/],
    ["resume.rtf", /can't read RTF files/],
    ["resume.pages", /can't read PAGES files/],
    ["photo.jpg", /isn't a PDF, Word \(\.docx\) or text file/],
  ])("%s is refused with a way forward", async (name, message) => {
    await expect(linesFromFile(new File(["x"], name))).rejects.toThrow(message);
  });

  test("files over 10 MB are refused before reading", async () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "huge.pdf", { type: "application/pdf" });
    await expect(linesFromFile(big)).rejects.toThrow(/over 10 MB/);
  });

  test("text files are read as text", async () => {
    const lines = await linesFromFile(new File(["Jo\r\nSKILLS\r\nGo"], "cv.txt", { type: "text/plain" }));
    expect(lines.map((l) => l.text)).toEqual(["Jo", "SKILLS", "Go"]);
  });
});
