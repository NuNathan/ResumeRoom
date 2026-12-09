import { linesFromRuns, type PageRuns, type Run } from "./layout";
import { linesFromText, type Line } from "./parse";

/*
 * Reads a resume file into lines of text, in the browser. Nothing is uploaded.
 * PDFs go through pdf.js, Word files through mammoth, text files as they are.
 */

export class ImportError extends Error {}

export const ACCEPT = ".pdf,.docx,.txt,.md";
const MAX_BYTES = 10 * 1024 * 1024;

export async function linesFromFile(file: File): Promise<Line[]> {
  if (file.size > MAX_BYTES) throw new ImportError(`${file.name} is over 10 MB. Try a smaller copy, or paste the text.`);
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return linesFromPdf(await file.arrayBuffer());
  if (name.endsWith(".docx")) return linesFromDocx(await file.arrayBuffer());
  if (name.endsWith(".txt") || name.endsWith(".md") || file.type.startsWith("text/")) return linesFromText(await file.text());
  if (name.endsWith(".doc") || name.endsWith(".rtf") || name.endsWith(".pages"))
    throw new ImportError(`We can't read ${extension(name)} files. Save it as a PDF or .docx, or paste the text.`);
  throw new ImportError(`${file.name} isn't a PDF, Word (.docx) or text file.`);
}

const extension = (name: string) => name.slice(name.lastIndexOf(".")).toUpperCase().slice(1);

/* ---------------------------------------------------------------- PDF */

let worker: Worker | undefined;

async function pdfjs() {
  const lib = await import("pdfjs-dist");
  if (!worker) {
    worker = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    lib.GlobalWorkerOptions.workerPort = worker;
  }
  return lib;
}

const BOLD_NAME = /bold|black|heavy|semibold|demibold|demi|[-,]bd\b|w[6-9]00/i;

type PdfJs = Pick<typeof import("pdfjs-dist"), "getDocument">;

export async function linesFromPdf(data: ArrayBuffer, lib: PdfJs | Promise<PdfJs> = pdfjs()): Promise<Line[]> {
  const { getDocument } = await lib;
  let doc;
  try {
    // fontExtraProperties gives each font its real name ("SourceSerif4-SemiBold"), which is how we tell bold.
    doc = await getDocument({ data: new Uint8Array(data), fontExtraProperties: true }).promise;
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException")
      throw new ImportError("This PDF has a password. Remove it, or paste the text instead.");
    throw new ImportError("We couldn't open that PDF. It may be damaged. Try pasting the text instead.");
  }
  try {
    const pages: PageRuns[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, 10); n++) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      // Font names (and so bold) are only known once the page's fonts load.
      const bold = new Map<string, boolean>();
      try {
        await page.getOperatorList();
        for (const id of new Set(content.items.flatMap((i) => ("fontName" in i ? [i.fontName] : [])))) {
          const font = page.commonObjs.has(id) ? (page.commonObjs.get(id) as { name?: string; bold?: boolean; black?: boolean }) : null;
          bold.set(id, !!font && (!!font.bold || !!font.black || BOLD_NAME.test(font.name ?? "")));
        }
      } catch {
        // Without fonts we still have sizes and positions.
      }
      const runs: Run[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str) continue;
        const [a, b, , d, x, y] = item.transform as number[];
        // Skip rotated text (sidebars set sideways, watermarks).
        if (Math.abs(b) > Math.abs(a) * 0.1) continue;
        const size = Math.abs(d) || Math.hypot(a, b) || item.height;
        runs.push({ str: item.str, x, y, w: item.width, size, bold: bold.get(item.fontName) });
      }
      pages.push({ width: view.width, height: view.height, runs });
      page.cleanup();
    }
    const lines = linesFromRuns(pages);
    if (lines.reduce((n, l) => n + l.text.length, 0) < 40)
      throw new ImportError(
        "This PDF has no text we can read. It's probably a scan or a picture of a resume. Paste the text instead.",
      );
    return lines;
  } finally {
    void doc.loadingTask.destroy();
  }
}

/* ---------------------------------------------------------------- Word */

export async function linesFromDocx(data: ArrayBuffer): Promise<Line[]> {
  const mammoth = await import("mammoth");
  let html: string;
  try {
    html = (await mammoth.convertToHtml({ arrayBuffer: data })).value;
  } catch {
    throw new ImportError("We couldn't open that Word file. Save it as a PDF, or paste the text instead.");
  }
  return linesFromHtml(html);
}

const BLOCK = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "TABLE"]);

/** Word's HTML (headings, bold runs, lists, layout tables) as lines with the same hints a PDF gives. */
export function linesFromHtml(html: string): Line[] {
  const dom = new DOMParser().parseFromString(html, "text/html");
  const out: Line[] = [];

  // Tabs stay: Word resumes use them to push dates to the right, and the parser reads them as a separator.
  const textOf = (el: Element) => (el.textContent ?? "").replace(/[^\S\t]+/g, " ").trim();
  const allBold = (el: Element) => {
    const text = textOf(el);
    if (!text) return false;
    const strong = [...el.querySelectorAll("strong, b")].reduce((n, s) => n + textOf(s).length, 0);
    return strong >= text.replace(/\s/g, "").length * 0.8;
  };

  const block = (el: Element) => {
    if (el.tagName === "TABLE") {
      for (const row of el.querySelectorAll(":scope > tbody > tr, :scope > tr")) {
        const cells = [...row.children];
        const simple = cells.every((c) => c.querySelectorAll("p, li").length <= 1);
        if (simple) {
          const text = cells.map(textOf).filter(Boolean).join(" | ");
          if (text) out.push({ text, bold: cells.every((c) => !textOf(c) || allBold(c)) });
        } else for (const cell of cells) walk(cell);
      }
      return;
    }
    const text = textOf(el);
    if (!text) {
      out.push({ text: "" });
      return;
    }
    const heading = /^H[1-6]$/.test(el.tagName);
    out.push({
      text: el.tagName === "LI" ? `• ${text}` : text,
      bold: heading || allBold(el),
      size: heading ? (el.tagName === "H1" ? 1.6 : 1.2) : 1,
    });
  };

  const walk = (root: Element) => {
    for (const child of root.children) {
      if (BLOCK.has(child.tagName)) {
        // A list item holding a nested list: its own text, then the nested items.
        if (child.tagName === "LI" && child.querySelector("ul, ol")) {
          const own = [...child.childNodes]
            .filter((n) => !(n instanceof Element && (n.tagName === "UL" || n.tagName === "OL")))
            .map((n) => n.textContent ?? "")
            .join(" ")
            .trim();
          if (own) out.push({ text: `• ${own}` });
          for (const list of child.querySelectorAll(":scope > ul, :scope > ol")) walk(list);
        } else block(child);
      } else walk(child);
    }
  };
  walk(dom.body);
  return out;
}
