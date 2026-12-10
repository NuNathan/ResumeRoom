"use client";

import type { Composed } from "./compose";
import type { LetterDoc } from "./letter";
import type { SheetSize } from "./size";
import type { Paper, Template } from "./types";

/** Builds the PDF in the browser and saves it. The PDF library loads only when needed. */
export async function downloadResumePdf(doc: Composed, template: Template, paper: Paper, size: SheetSize | undefined, filename: string) {
  const [{ pdf }, { ResumePdf }] = await Promise.all([import("@react-pdf/renderer"), import("@/components/resume-pdf")]);
  save(await pdf(<ResumePdf doc={doc} template={template} paper={paper} size={size} />).toBlob(), filename);
}

export async function downloadLetterPdf(letter: LetterDoc, template: Template, paper: Paper, filename: string) {
  const [{ pdf }, { LetterPdf }] = await Promise.all([import("@react-pdf/renderer"), import("@/components/resume-pdf")]);
  save(await pdf(<LetterPdf letter={letter} template={template} paper={paper} />).toBlob(), filename);
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function pdfFilename(name: string, title: string) {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return `${[slug(name), slug(title)].filter(Boolean).join("-") || "resume"}.pdf`;
}
