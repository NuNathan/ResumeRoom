import { contactLine, recency } from "./compose";
import type { AppState, CoverLetter, ItemOf, Resume } from "./types";

/** A cover letter ready to print. */
export type LetterDoc = {
  name: string;
  contact: string[];
  date: string;
  /** Recipient lines. */
  to: string[];
  greeting: string;
  /** Each paragraph may keep single line breaks. */
  paragraphs: string[];
  closing: string;
  signature: string;
};

/** A placeholder left in a template draft, like "[Add a result]". */
export const PLACEHOLDER = /\[[^\]\n]{2,}\]/;

export function blankLetter(target: Resume["target"]): CoverLetter {
  return { to: target.company.trim(), greeting: "Dear Hiring Manager,", body: "", closing: "Sincerely," };
}

export function formatLetterDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

export function composeLetter(
  state: Pick<AppState, "profile" | "items">,
  resume: Pick<Resume, "picks" | "letter" | "hideContact">,
  today = new Date(),
): LetterDoc {
  const letter = resume.letter ?? { to: "", greeting: "", body: "", closing: "" };
  const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
  return {
    name: state.profile.name,
    contact: contactLine(state, resume),
    date: formatLetterDate(today),
    to: lines(letter.to),
    greeting: letter.greeting.trim(),
    paragraphs: letter.body
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean),
    closing: letter.closing.trim(),
    signature: state.profile.name,
  };
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/**
 * "Led the design system." → "led the design system", to follow "I". Null when the line
 * can't follow "I", like one starting with an acronym ("AWS migration…").
 */
function asClause(line: string): string | null {
  const t = line.trim().replace(/[.;]+$/, "");
  if (/^I\s/.test(t)) return t.slice(2);
  if (/^\p{Lu}{2}/u.test(t) || /^\d/.test(t)) return null;
  return t.charAt(0).toLowerCase() + t.slice(1);
}

function recentRole(job: ItemOf<"experience">, line: string | undefined): string {
  const lead = `In my most recent role as ${job.role} at ${job.org}`;
  if (!line) return `${lead}, [describe what you did and the difference it made].`;
  const clause = asClause(line);
  if (clause) return `${lead}, I ${clause}. [Add a result that matches what the job post asks for.]`;
  return `${lead}: ${line.trim().replace(/[.;]+$/, "")}. [Say this as a sentence, with a result that matches the job post.]`;
}

/**
 * A first draft built from the job and what the resume picks, with [brackets] where only
 * you can say it. Not written by AI: it's a fill-in template.
 */
export function starterLetter(state: Pick<AppState, "items">, resume: Pick<Resume, "picks" | "target">): CoverLetter {
  const role = resume.target.role.trim();
  const company = resume.target.company.trim();
  const posting = resume.target.posting.toLowerCase();
  const picked = state.items.filter((i) => resume.picks[i.id]);

  const jobs = (picked.some((i) => i.kind === "experience") ? picked : state.items).filter(
    (i): i is ItemOf<"experience"> => i.kind === "experience",
  );
  const job = [...jobs].sort((a, b) => recency(b).localeCompare(recency(a)))[0];
  const chosen = job && resume.picks[job.id]?.bullets;
  const line = job?.bullets.find((b) => !chosen || chosen.includes(b.id))?.text;

  const skills = picked.filter((i): i is ItemOf<"skill"> => i.kind === "skill").map((s) => s.name);
  const top = [...skills.filter((s) => posting.includes(s.toLowerCase())), ...skills.filter((s) => !posting.includes(s.toLowerCase()))].slice(0, 3);

  const paragraphs = [
    `I'm writing to apply for the ${role || "[role]"} role${company ? ` at ${company}` : ""}. [Say what draws you to ${company || "the company"} and to this role in particular.]`,
    job
      ? recentRole(job, line)
      : "[Describe the work you've done that best matches this role, and what came of it.]",
    top.length ? `I'd bring experience with ${andList(top)}. [Say how that fits what the team needs.]` : "",
    `Thank you for your time. I'd welcome the chance to talk about how I could help ${company || "your team"}.`,
  ];

  return {
    to: company,
    greeting: company ? `Dear ${company} hiring team,` : "Dear Hiring Manager,",
    body: paragraphs.filter(Boolean).join("\n\n"),
    closing: "Sincerely,",
  };
}
