import type { Resume } from "./types";

/** Lowercase, without accents, so "Montréal" finds "montreal". */
function fold(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * Whether a resume matches a search: every word must appear in its job title, company or
 * resume name, so "engineer stripe" finds a Software Engineer resume for Stripe.
 */
export function resumeMatches(resume: Pick<Resume, "title" | "target">, query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold([resume.target.role, resume.target.company, resume.title].join("\n"));
  return words.every((w) => haystack.includes(w));
}
