/*
 * Where the preview breaks pages, the way the PDF does: never inside a job, project or
 * skills group (unless it's taller than a page), and never with a section heading last on
 * a page.
 */

/**
 * A piece of the page that the PDF keeps whole, in px down the content. `parts` are where
 * it can break if it's taller than a whole page.
 */
export type Block = { top: number; bottom: number; keepWithNext: boolean; parts?: Block[] };

/** What the PDF never splits (components/resume-pdf.tsx `wrap={false}`), on the HTML sheet. */
export const BLOCKS =
  "header, .s-summary, h2, .s-entry, .s-skills > div, .l-date, .l-to, .l-greeting, .l-body > p, .l-closing, .l-signature";
/** Inside an entry: where one too tall for a page breaks instead. */
export const PARTS = ".s-row, .s-under, .s-sub, .s-detail, li";
/** What stays with what follows it: a heading with the first entry under it, a title row with its lines. */
export const KEEP_WITH_NEXT = "h2, .s-row, .s-under, .s-sub, .s-detail";

/** More than this is a runaway, not a resume. */
const MOST = 20;

/**
 * Where each page starts, in px down the content; the first is 0. A page ends before the
 * first block that doesn't fit, pulled back past any heading that would be left at the
 * bottom. A block taller than a whole page breaks between its parts, or failing that is cut
 * where the page ends.
 */
export function pageStarts(whole: Block[], usable: number): number[] {
  const starts = [0];
  if (usable <= 0) return starts;
  const blocks = whole.flatMap((b) => (b.parts?.length && b.bottom - b.top > usable ? b.parts : [b]));
  let i = 0;
  while (starts.length < MOST) {
    const start = starts[starts.length - 1];
    const end = start + usable;
    while (i < blocks.length && blocks[i].bottom <= end + 0.5) i++;
    if (i >= blocks.length) break;
    let j = i;
    while (j > 0 && blocks[j - 1].keepWithNext && blocks[j - 1].top > start) j--;
    const next = blocks[j].top > start ? blocks[j].top : end;
    starts.push(next);
    i = next === end ? i : j;
  }
  return starts;
}

/** How many pages the content fills, counting the last one as a fraction: 1.4 is a page and a bit. */
export function pagesFilled(starts: number[], contentH: number, usable: number): number {
  if (usable <= 0 || contentH <= 0) return 0;
  const last = starts[starts.length - 1];
  return starts.length - 1 + Math.min(1, (contentH - last) / usable);
}
