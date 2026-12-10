import { describe, expect, test } from "vitest";
import { pageStarts, pagesFilled, type Block } from "@/lib/pages";

/** Blocks stacked from the top, each `h` tall; a string marks one kept with the next. */
function stack(...hs: (number | string)[]): Block[] {
  let y = 0;
  return hs.map((h) => {
    const height = typeof h === "string" ? Number(h) : h;
    const b = { top: y, bottom: y + height, keepWithNext: typeof h === "string" };
    y += height;
    return b;
  });
}

describe("page breaks", () => {
  test("what fits stays on one page", () => {
    expect(pageStarts(stack(30, 30, 30), 100)).toEqual([0]);
  });

  test("a page ends before the first block that doesn't fit, never inside it", () => {
    // 0-40, 40-80, 80-120: the third doesn't fit in 100, so page two starts at 80.
    expect(pageStarts(stack(40, 40, 40), 100)).toEqual([0, 80]);
  });

  test("a heading or title row isn't left at the bottom of a page", () => {
    // 0-40, 40-70 heading, 70-110: the heading moves down with the block it introduces.
    expect(pageStarts(stack(40, "30", 40), 100)).toEqual([0, 40]);
    // Two in a row (a section heading, then a job's title row) move down together.
    expect(pageStarts(stack(40, "20", "20", 40), 100)).toEqual([0, 40]);
  });

  test("an entry stays whole; only one taller than a page breaks, between its lines", () => {
    const entry = (top: number, lines: number): Block => ({
      top,
      bottom: top + lines * 20,
      keepWithNext: false,
      parts: Array.from({ length: lines }, (_, n) => ({ top: top + n * 20, bottom: top + (n + 1) * 20, keepWithNext: n === 0 })),
    });
    // 0-60, then an entry 60-140: it doesn't fit in 100, so it all moves to page two.
    expect(pageStarts([...stack(60), entry(60, 4)], 100)).toEqual([0, 60]);
    // An entry of 7 lines (140) can't fit any page of 100: it breaks after its fifth line.
    expect(pageStarts([entry(0, 7)], 100)).toEqual([0, 100]);
  });

  test("a block taller than a page is cut where the page ends", () => {
    expect(pageStarts(stack(250), 100)).toEqual([0, 100, 200]);
  });

  test("a page that starts with headings doesn't loop forever", () => {
    expect(pageStarts(stack("60", "60", 60), 100)).toEqual([0, 60, 120]);
  });

  test("how much is filled counts the last page as a fraction", () => {
    expect(pagesFilled([0], 50, 100)).toBe(0.5);
    expect(pagesFilled([0, 80], 120, 100)).toBeCloseTo(1.4);
    expect(pagesFilled([0], 0, 100)).toBe(0);
  });
});
