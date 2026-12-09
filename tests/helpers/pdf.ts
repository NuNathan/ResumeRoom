import { renderToBuffer } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import { linesFromPdf } from "@/lib/import/extract";
import { parseResume } from "@/lib/import/parse";

/*
 * PDFs in Node: @react-pdf renders them, pdf.js (its Node build) reads them back through the
 * same code the browser uses (lib/import/extract.ts), just without a web worker.
 */

type PdfJs = typeof import("pdfjs-dist");

let lib: Promise<PdfJs> | undefined;
function pdfjs(): Promise<PdfJs> {
  lib ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
    m.GlobalWorkerOptions.workerSrc = `${process.cwd()}/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs`;
    return m as unknown as PdfJs;
  });
  return lib;
}

export async function renderPdf(doc: ReactElement): Promise<ArrayBuffer> {
  const buf = await renderToBuffer(doc as Parameters<typeof renderToBuffer>[0]);
  return new Uint8Array(buf).buffer;
}

export const readPdf = (data: ArrayBuffer) => linesFromPdf(data, pdfjs());

export async function importPdf(doc: ReactElement) {
  return parseResume(await readPdf(await renderPdf(doc)));
}
