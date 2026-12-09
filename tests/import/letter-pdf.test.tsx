import { beforeAll, expect, test } from "vitest";
import { LetterPdf } from "@/components/resume-pdf";
import { composeLetter, starterLetter } from "@/lib/letter";
import { sampleState } from "@/lib/seed";
import type { Paper, Template } from "@/lib/types";
import { readPdf, renderPdf } from "../helpers/pdf";

/* Cover letter PDFs: rendered with the app's own templates, then read back as text. */

beforeAll(() => {
  // The templates load their fonts from the site; in Node that's the public folder.
  (globalThis as { window?: unknown }).window = { location: { origin: `${process.cwd()}/public` } };
});

const sample = sampleState();
const resume = sample.resumes[0];
const letter = {
  to: "Pat Lee\nAcme Inc.",
  greeting: "Dear Pat,",
  body: "I'm writing to apply for the Frontend Engineer role at Acme.\n\nAt Fieldnote I led the design system, used by five product teams.\n\nThank you for your time.",
  closing: "Sincerely,",
};

test.each<[Template, Paper]>([
  ["classic", "letter"],
  ["modern", "a4"],
  ["compact", "letter"],
])("a %s letter on %s paper reads back in order", async (template, paper) => {
  const doc = composeLetter(sample, { ...resume, letter }, new Date(2026, 11, 9));
  const lines = (await readPdf(await renderPdf(<LetterPdf letter={doc} template={template} paper={paper} />))).map((l) => l.text);

  const expected = [
    sample.profile.name,
    "December 9, 2026",
    "Pat Lee",
    "Acme Inc.",
    "Dear Pat,",
    "I'm writing to apply for the Frontend Engineer role at Acme.",
    "At Fieldnote I led the design system, used by five product teams.",
    "Thank you for your time.",
    "Sincerely,",
  ];
  let at = -1;
  for (const want of expected) {
    const found = lines.findIndex((l, i) => i > at && l.includes(want));
    expect(found, `"${want}" after line ${at} in:\n${lines.join("\n")}`).toBeGreaterThan(at);
    at = found;
  }
  expect(lines.at(-1)).toBe(sample.profile.name); // the signature
  expect(lines.join(" ")).toContain(sample.profile.email);
});

test("a template draft renders too, brackets and all", async () => {
  const draft = starterLetter(sample, resume);
  const doc = composeLetter(sample, { ...resume, letter: draft });
  const text = (await readPdf(await renderPdf(<LetterPdf letter={doc} template="classic" paper="letter" />))).map((l) => l.text).join(" ");
  expect(text).toContain("[Say what draws you to");
});
