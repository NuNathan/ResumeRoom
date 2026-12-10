import { PAPER } from "../lib/compose";
import { DEFAULT_SIZE, type SheetSize } from "../lib/size";
import type { Paper, Template } from "../lib/types";

/*
 * How much fits on a page, for the agents to plan with. They can't see the page, so they
 * get it in lines and characters, worked out from the same type sizes and margins as the
 * PDF (styles() in components/resume-pdf.tsx: keep the two in step). Estimates: the page
 * itself has the last word, and the composer trims picks that still don't fit.
 */

/** Average width of a character of English text, in ems, measured from the fonts in public/fonts. */
const EM_PER_CHAR = { serif: 0.485, sans: 0.4585 };
/**
 * Lines wrap at word ends, so they hold a little less than their width. For resume lines
 * this was measured against the rendered PDF (tests/import/page-estimate.test.tsx): about
 * 1% less. The letter keeps a wider margin, so its word budget errs on the short side.
 */
const WRAP = { resume: 0.99, letter: 0.94 };
/** A word and the space after it, on average. */
const CHARS_PER_WORD = 6.2;

function type(template: Template, letter: boolean, size: SheetSize = DEFAULT_SIZE) {
  const compact = template === "compact";
  const { font: kf, spacing: ks, margin: km } = size;
  const body = ((compact ? 8.75 : 9.75) + (letter ? 1 : 0)) * kf;
  return {
    body,
    line: body * (letter ? (compact ? 1.4 : 1.45) : compact ? 1.32 : 1.36) * ks,
    padV: (compact ? 34 : 42) * km,
    padH: (compact ? 38 : 46) * km,
    gap: (compact ? 8 : 11) * ks,
    ks,
    name: (compact ? 17 : template === "modern" ? 22 : 21) * kf,
    em: template === "classic" ? EM_PER_CHAR.serif : EM_PER_CHAR.sans,
    h2: body * (template === "modern" ? 1.15 : 1.08),
  };
}

const half = (n: number) => Math.round(n * 2) / 2;

/** A resume page, in lines of body text. */
export type ResumeFit = {
  /** Room on each page. */
  linesPerPage: number;
  /** Characters in one line of a bullet. */
  bulletChars: number;
  /** Characters in a full-width line: the summary, a skills group. */
  lineChars: number;
  /** Name and contact line. */
  header: number;
  /** Space above a section and its heading. */
  heading: number;
  /** Space after each job, project or other item. */
  afterItem: number;
};

/** `size`: the resume's text, spacing and margins (lib/size.ts). */
export function resumeFit(template: Template, paper: Paper, size: SheetSize = DEFAULT_SIZE): ResumeFit {
  const t = type(template, false, size);
  const width = PAPER[paper].widthPt - 2 * t.padH;
  const chars = (w: number) => Math.floor((w / (t.body * t.em)) * WRAP.resume);
  return {
    linesPerPage: Math.floor((PAPER[paper].heightPt - 2 * t.padV) / t.line),
    // A bullet is indented by its dot.
    bulletChars: chars(width - 12),
    lineChars: chars(width),
    header: half((t.name * 1.1 + 4 * t.ks + t.body * 0.95 * (t.line / t.body)) / t.line),
    heading: half((t.gap + t.h2 * (t.line / t.body) + 6 * t.ks) / t.line),
    afterItem: half((5 * t.ks) / t.line),
  };
}

/** Lines a text takes when it wraps every `chars` characters. */
export function linesOf(text: string, chars: number): number {
  return Math.max(1, Math.ceil(text.trim().length / chars));
}

/** A cover letter on one page: the words its body can hold. */
export type LetterFit = { words: number; lines: number; lineChars: number };

export function letterFit(template: Template, paper: Paper): LetterFit {
  const t = type(template, true);
  const width = PAPER[paper].widthPt - 2 * t.padH;
  const lineChars = Math.floor((width / (t.body * t.em)) * WRAP.letter);
  const usable = PAPER[paper].heightPt - 2 * t.padV;
  // Everything but the body, as styled: header, date, who it's to (two lines), greeting,
  // the gaps between four paragraphs, closing and signature.
  const header = t.name * 1.1 + 4 + t.body * 0.95 * (t.line / t.body);
  const around = header + (22 + t.line) + (12 + 2 * t.line) + (14 + t.line) + 3 * 9 + (14 + t.line) + (26 + t.line);
  // Each paragraph's last line is half empty, on average.
  const lines = Math.floor((usable - around) / t.line) - 2;
  return { lines, lineChars, words: Math.floor((lines * lineChars) / CHARS_PER_WORD / 10) * 10 };
}
