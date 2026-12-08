import { FileText } from "lucide-react";
import type { Resume } from "@/lib/types";

/** "A", "A and B", "A, B and C", "A, B, C and 2 more". */
export function titleList(resumes: Pick<Resume, "title">[], max = 3): string {
  const names = resumes.map((r) => `“${r.title || "Untitled"}”`);
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= max) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}

/**
 * Tells someone editing library data which saved resumes the change will reach.
 * Resumes point at the library rather than copying it, so every edit is live on them.
 */
export function ResumeImpact({ resumes, children }: { resumes: Pick<Resume, "id" | "title">[]; children: React.ReactNode }) {
  if (resumes.length === 0) return null;
  return (
    <div role="note" className="flex gap-3 rounded-control border border-pen/25 bg-pen-wash px-3.5 py-3 text-sm text-ink">
      <FileText className="mt-0.5 size-4 shrink-0 text-pen" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

/** "This is on 2 of your saved resumes: “A” and “B”." */
export function onResumesText(resumes: Pick<Resume, "title">[]) {
  return resumes.length === 1
    ? `This is on your saved resume ${titleList(resumes)}.`
    : `This is on ${resumes.length} of your saved resumes: ${titleList(resumes)}.`;
}
