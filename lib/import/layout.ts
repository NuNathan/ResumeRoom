import type { Line } from "./parse";

/** A run of text on a PDF page, in PDF points (y grows upward, at the baseline). */
export type Run = { str: string; x: number; y: number; w: number; size: number; bold?: boolean };

export type PageRuns = { width: number; height: number; runs: Run[] };

/*
 * PDF text has no lines or paragraphs, only runs of glyphs placed on a page. This rebuilds
 * lines from position: runs that share a baseline form a line, a wide horizontal gap
 * (right-aligned dates, a tab) becomes " | ", and a two-column layout is read one column
 * at a time.
 */

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** The size most characters are set in. */
function bodySize(pages: PageRuns[]): number {
  const count = new Map<number, number>();
  for (const p of pages)
    for (const r of p.runs) {
      const k = Math.round(r.size * 2) / 2;
      count.set(k, (count.get(k) ?? 0) + r.str.length);
    }
  let best = 10;
  let most = 0;
  for (const [k, n] of count) if (n > most) [best, most] = [k, n];
  return best;
}

/**
 * Finds a vertical gutter that splits the page into two columns of text, if there is one.
 * Returns the gutter's x and the y below which the columns start (a full-width header can
 * sit above them).
 */
function findGutter(page: PageRuns): { x: number; below: number } | null {
  const runs = page.runs;
  const total = runs.reduce((n, r) => n + r.str.length, 0);
  if (total < 200) return null;
  let best: { x: number; below: number; score: number } | null = null;
  for (let x = page.width * 0.22; x <= page.width * 0.78; x += 4) {
    const crossing = runs.filter((r) => r.x < x - 1 && r.x + r.w > x + 1);
    // Full-width lines are allowed only at the top (a name and contact line over both columns).
    const below = crossing.length ? Math.min(...crossing.map((r) => r.y)) - 1 : page.height;
    if (below < page.height * 0.6) continue;
    const body = runs.filter((r) => r.y < below);
    const left = body.filter((r) => r.x + r.w <= x);
    const right = body.filter((r) => r.x >= x);
    const chars = (rs: Run[]) => rs.reduce((n, r) => n + r.str.length, 0);
    const l = chars(left);
    const rt = chars(right);
    if (Math.min(l, rt) < total * 0.15) continue;
    // Right-aligned dates in a one-column layout also leave a gap. Real columns have lines
    // starting at the gutter's right, not just ending at the margin.
    const rightStarts = new Set(right.map((r) => Math.round(r.x / 3)));
    const rightLines = new Set(right.map((r) => Math.round(r.y)));
    const leftLines = new Set(left.map((r) => Math.round(r.y)));
    const shared = [...rightLines].filter((y) => leftLines.has(y)).length;
    if (shared > rightLines.size * 0.7) continue;
    if (rightStarts.size > 12) continue;
    const score = Math.min(l, rt);
    if (!best || score > best.score) best = { x, below, score };
  }
  return best && { x: best.x, below: best.below };
}

type Built = Line & { y: number; height: number; page: number };

function buildLines(runs: Run[], body: number, left: number, page: number): Built[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Run[][] = [];
  for (const r of sorted) {
    const row = rows.at(-1);
    // Same line when baselines are within a third of the text size (superscripts, mixed fonts).
    if (row && Math.abs(row[0].y - r.y) <= Math.max(row[0].size, r.size) * 0.35) row.push(r);
    else rows.push([r]);
  }
  const out: Built[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    let end = -Infinity;
    let boldChars = 0;
    let chars = 0;
    for (const r of row) {
      const gap = r.x - end;
      const em = r.size;
      if (text) {
        if (gap > em * 1.6) text += " | ";
        else if (gap > em * 0.12 && !/\s$/.test(text) && !/^\s/.test(r.str)) text += " ";
      }
      text += r.str;
      end = Math.max(end, r.x + r.w);
      const n = r.str.trim().length;
      chars += n;
      if (r.bold) boldChars += n;
    }
    text = text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const size = median(row.map((r) => r.size));
    out.push({
      text,
      size: size / body,
      bold: chars > 0 && boldChars / chars > 0.6,
      x: Math.min(...row.map((r) => r.x)) - left,
      y: row[0].y,
      height: size,
      page,
    });
  }
  return out;
}

const PAGE_FURNITURE = /^(?:page\s*)?\d{1,2}(?:\s*(?:of|\/)\s*\d{1,2})?$/i;

export function linesFromRuns(pages: PageRuns[]): Line[] {
  const body = bodySize(pages);
  const built: Built[] = [];
  pages.forEach((page, pi) => {
    const runs = page.runs.filter((r) => r.str.trim());
    if (!runs.length) return;
    const left = Math.min(...runs.map((r) => r.x));
    const gutter = findGutter({ ...page, runs });
    if (!gutter) {
      built.push(...buildLines(runs, body, left, pi));
      return;
    }
    const top = runs.filter((r) => r.y >= gutter.below);
    const rest = runs.filter((r) => r.y < gutter.below);
    const l = rest.filter((r) => r.x < gutter.x);
    const r = rest.filter((r) => r.x >= gutter.x);
    built.push(...buildLines(top, body, left, pi));
    built.push(...buildLines(l, body, left, pi));
    if (r.length) built.push(...buildLines(r, body, Math.min(...r.map((x) => x.x)), pi));
  });

  // Line spacing in the body text, to tell a paragraph break from the next line.
  const steps: number[] = [];
  for (let i = 1; i < built.length; i++) {
    const a = built[i - 1];
    const b = built[i];
    const d = a.y - b.y;
    if (a.page === b.page && d > 0 && d < body * 2.2) steps.push(d);
  }
  const step = median(steps) || body * 1.3;

  return built
    .filter((l) => !PAGE_FURNITURE.test(l.text))
    .map((l, i, all) => {
      const prev = all[i - 1];
      const d = prev && prev.page === l.page ? prev.y - l.y : 0;
      const gapBefore = !!prev && (d > step * 1.45 || d < 0);
      return { text: l.text, size: l.size, bold: l.bold, x: l.x, gapBefore };
    });
}
