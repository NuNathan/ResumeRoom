/*
 * A resume's size: its text, line spacing and margins, each as a share of its style's own
 * (1 is the style as designed). The preview (globals.css), the PDF (resume-pdf.tsx) and
 * the agents' page figures (convex/aiFit.ts) all scale by the same three numbers.
 */

export type SheetSize = {
  /** Every font size. */
  font: number;
  /** Line height and the space between parts. */
  spacing: number;
  /** The page's margins. */
  margin: number;
};

export type SizeKey = keyof SheetSize;

export const DEFAULT_SIZE: SheetSize = { font: 1, spacing: 1, margin: 1 };

/**
 * How far fitting to the page may go: enough to pull in a few lines or fill out a page,
 * not so far that it looks cramped or blown up.
 */
export const FIT_RANGE: Record<SizeKey, [number, number]> = {
  font: [0.94, 1.06],
  spacing: [0.9, 1.1],
  margin: [0.8, 1.2],
};

/** How far you can set each by hand. */
export const MANUAL_RANGE: Record<SizeKey, [number, number]> = {
  font: [0.85, 1.15],
  spacing: [0.8, 1.3],
  margin: [0.5, 1.5],
};

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, n));

/**
 * The size at one point between the tightest fit (-1) and the loosest (1), all three
 * moving together: 0 is the style as designed.
 */
export function sizeAt(density: number): SheetSize {
  const d = clamp(density, [-1, 1]);
  const at = ([lo, hi]: [number, number]) => round(d < 0 ? 1 + d * (1 - lo) : 1 + d * (hi - 1));
  return { font: at(FIT_RANGE.font), spacing: at(FIT_RANGE.spacing), margin: at(FIT_RANGE.margin) };
}

/** A size as sent, kept within what can be set by hand. */
export function cleanSize(s: SheetSize): SheetSize {
  return {
    font: round(clamp(s.font || 1, MANUAL_RANGE.font)),
    spacing: round(clamp(s.spacing || 1, MANUAL_RANGE.spacing)),
    margin: round(clamp(s.margin || 1, MANUAL_RANGE.margin)),
  };
}

export const sameSize = (a: SheetSize, b: SheetSize) =>
  Math.abs(a.font - b.font) < 0.002 && Math.abs(a.spacing - b.spacing) < 0.002 && Math.abs(a.margin - b.margin) < 0.002;

/** CSS variables for a sheet of this size. */
export function sizeVars(s: SheetSize = DEFAULT_SIZE): Record<string, string> {
  return { "--k-font": String(s.font), "--k-space": String(s.spacing), "--k-margin": String(s.margin) };
}
