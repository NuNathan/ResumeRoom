import { describe, expect, test } from "vitest";
import { linesFromRuns, type PageRuns, type Run } from "@/lib/import/layout";

const LETTER = { width: 612, height: 792 };
/** A run of text at (x, y) in 10pt type; width is estimated from its length. */
const run = (str: string, x: number, y: number, over: Partial<Run> = {}): Run => ({ str, x, y, w: str.length * 5, size: 10, ...over });
const page = (runs: Run[]): PageRuns => ({ ...LETTER, runs });
const texts = (pages: PageRuns[]) => linesFromRuns(pages).map((l) => l.text);

describe("rebuilding lines", () => {
  test("runs on one baseline join in reading order, with spaces where there were gaps", () => {
    expect(texts([page([run("world", 80, 700), run("Hello", 50, 700)])])).toEqual(["Hello world"]);
  });

  test("runs that touch join without a space (words split by the PDF)", () => {
    expect(texts([page([run("Engin", 50, 700), run("eer", 75, 700)])])).toEqual(["Engineer"]);
  });

  test("a wide gap, like a right-aligned date, becomes a separator", () => {
    expect(texts([page([run("Engineer, Acme", 50, 700), run("2020 – 2021", 480, 700)])])).toEqual(["Engineer, Acme | 2020 – 2021"]);
  });

  test("lines go top to bottom; slightly raised text stays on its line", () => {
    expect(texts([page([run("second", 50, 686), run("first", 50, 700), run("x", 80, 702)])])).toEqual(["first x", "second"]);
  });

  test("pages follow each other and page numbers are dropped", () => {
    const one = page([run("Page one", 50, 700), run("1", 300, 30)]);
    const two = page([run("Page two", 50, 700), run("Page 2 of 2", 280, 30)]);
    expect(texts([one, two])).toEqual(["Page one", "Page two"]);
  });
});

describe("what each line carries", () => {
  test("size relative to body text, bold, indent and gaps", () => {
    const body = Array.from({ length: 20 }, (_, i) => run(`Body line number ${i}`, 50, 600 - i * 13));
    const lines = linesFromRuns([
      page([run("Jane Doe", 50, 740, { size: 20, bold: true }), run("EXPERIENCE", 50, 700, { size: 12, bold: true }), run("• indented", 60, 687), ...body]),
    ]);
    expect(lines[0]).toMatchObject({ text: "Jane Doe", bold: true, size: 2 });
    expect(lines[1]).toMatchObject({ text: "EXPERIENCE", bold: true, size: 1.2, gapBefore: true });
    expect(lines[2]).toMatchObject({ text: "• indented", x: 10, gapBefore: false });
    expect(lines[3]).toMatchObject({ gapBefore: true }); // 87pt below the line above
    expect(lines[4]).toMatchObject({ gapBefore: false });
  });
});

describe("two-column layouts", () => {
  // A sidebar (x 20–170) and a main column (x 220–560), each with its own lines.
  const sidebar = Array.from({ length: 15 }, (_, i) => run(`Side ${String(i).padStart(2, "0")} text`, 20, 700 - i * 14));
  const main = Array.from({ length: 15 }, (_, i) => run(`Main column line ${String(i).padStart(2, "0")} with more text here`, 220, 693 - i * 14));

  test("are read one column at a time, left first", () => {
    const out = texts([page([...main, ...sidebar])]);
    expect(out.slice(0, 15).every((t) => t.startsWith("Side"))).toBe(true);
    expect(out.slice(15).every((t) => t.startsWith("Main"))).toBe(true);
  });

  test("a full-width header above the columns comes first", () => {
    const header = run("Priya Raman — Marketing Manager — London", 20, 760, { w: 500 });
    const out = texts([page([...main, ...sidebar, header])]);
    expect(out[0]).toBe("Priya Raman — Marketing Manager — London");
    expect(out[1]).toMatch(/^Side/);
  });

  test("right-aligned dates in one column are not mistaken for a second column", () => {
    const rows = Array.from({ length: 30 }, (_, i) => [
      run(`Role number ${i} at Company ${i}`, 50, 700 - i * 14),
      run(`Jan 20${String(i % 25).padStart(2, "0")}`, 500, 700 - i * 14),
    ]).flat();
    const out = texts([page(rows)]);
    expect(out).toHaveLength(30);
    expect(out[0]).toBe("Role number 0 at Company 0 | Jan 2000");
  });
});
