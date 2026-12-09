// @vitest-environment happy-dom
import { describe, expect, test, vi } from "vitest";
import { linesFromDocx, linesFromFile, linesFromHtml } from "@/lib/import/extract";
import { parseResume } from "@/lib/import/parse";
import { docx } from "./fixtures/docx";

/* Word files go through mammoth (Word → HTML) and then the same parser as everything else. */

// The app ships mammoth's browser build (its package.json "browser" field); Node would pick
// the Node build, which reads files differently. Test the one that ships.
vi.mock("mammoth", async () => {
  const browserBuild = (await import("mammoth/mammoth.browser.js")).default as typeof import("mammoth");
  return { ...browserBuild, default: browserBuild };
});

const dana = () =>
  docx([
    { text: "Dana Whitfield", bold: true, style: "Title" },
    { text: "Operations Lead · dana.whitfield@example.com · 312-555-0175 · Chicago, IL" },
    { text: "Summary", style: "Heading1" },
    { text: "Operations lead who turns chaotic warehouses into calm ones. Twelve years across logistics, retail and e-commerce." },
    { text: "Experience", style: "Heading1" },
    { text: "Operations Manager, Northwind Logistics\tApril 2019 – Present", bold: true },
    { text: "Run a 200,000 sq ft fulfillment center with 140 staff across three shifts", bullet: true },
    { text: "Cut order-to-ship time from 26 to 9 hours by re-slotting fast movers", bullet: true },
    { text: "Shift Supervisor, Target\t2014 – 2019", bold: true },
    { text: "Led a team of 25 on overnight replenishment", bullet: true },
    { text: "Education", style: "Heading1" },
    { table: [["Bachelor of Business Administration, DePaul University", "2013"]] },
    { text: "Skills", style: "Heading1" },
    { text: "Lean / Six Sigma, WMS (Manhattan, SAP EWM), Forecasting, Hiring and training, Excel" },
  ]);

describe("a Word resume", () => {
  test("headings, bold titles with tabbed dates, bullet lists and a layout table", async () => {
    const { items, contact } = parseResume(await linesFromDocx(await dana()));
    expect(contact).toEqual({ name: "Dana Whitfield", headline: "Operations Lead", email: "dana.whitfield@example.com", phone: "312-555-0175", location: "Chicago, IL" });
    const jobs = items.filter((i) => i.kind === "experience");
    expect(jobs.map((j) => j.kind === "experience" && [j.role, j.org, j.start, j.end, j.bullets.length])).toEqual([
      ["Operations Manager", "Northwind Logistics", "2019-04", null, 2],
      ["Shift Supervisor", "Target", "2014", "2019", 1],
    ]);
    expect(items.find((i) => i.kind === "education")).toMatchObject({ degree: "Bachelor of Business Administration", school: "DePaul University", end: "2013" });
    expect(items.filter((i) => i.kind === "skill").map((i) => i.kind === "skill" && i.name)).toEqual([
      "Lean / Six Sigma",
      "WMS (Manhattan, SAP EWM)",
      "Forecasting",
      "Hiring and training",
      "Excel",
    ]);
    expect(items.find((i) => i.kind === "summary")).toMatchObject({ text: expect.stringMatching(/^Operations lead/) });
  });

  test("is picked by its extension", async () => {
    const file = new File([await dana()], "Dana CV.docx");
    expect((await linesFromFile(file)).length).toBeGreaterThan(10);
  });

  test("a file that isn't really a .docx says so", async () => {
    await expect(linesFromDocx(new TextEncoder().encode("not a zip").buffer)).rejects.toThrow(/couldn't open that Word file/);
  });
});

describe("Word's HTML", () => {
  test("nested lists keep both levels, empty paragraphs become gaps", () => {
    const lines = linesFromHtml("<p>A</p><p></p><ul><li>Parent<ul><li>Child</li></ul></li></ul>");
    expect(lines).toEqual([
      { text: "A", bold: false, size: 1 },
      { text: "" },
      { text: "• Parent" },
      { text: "• Child", bold: false, size: 1 },
    ]);
  });

  test("a paragraph that's all bold is bold; a bold word in a sentence isn't", () => {
    const [a, b] = linesFromHtml("<p><strong>Acme Corp</strong></p><p>I led <strong>three</strong> teams</p>");
    expect([a.bold, b.bold]).toEqual([true, false]);
  });
});
