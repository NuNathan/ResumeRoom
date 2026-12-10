import type { AiStep, CompanyResearch, JobSummary } from "./validators";

/*
 * Deciding what an AI run needs to do, shared by the server and the page: whether the job
 * post needs (re)reading, whether the company needs researching, and which company name to
 * keep. No model is called here.
 */

export type Target = { role: string; company: string; posting: string; url?: string };

/* ---------------------------------------------------------------- links and names */

/** A link someone typed, made whole ("acme.com/jobs/1" works), or null if it isn't one. */
export function jobUrl(raw: string | undefined): string | null | undefined {
  const s = raw?.trim();
  if (!s) return undefined;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/** A short, stable fingerprint of pasted text (FNV-1a), to notice when it changes. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * What the job post reader would read: the pasted post if there is one (it's what the
 * applicant sees), else the link. Null for neither. Pasting the post after a link that
 * couldn't be opened changes this, so the post is read again.
 */
export function jobSource(t: Target): string | null {
  const text = t.posting.trim();
  if (text) return `text:${fingerprint(text)}`;
  return jobUrl(t.url) ?? null;
}

const LEGAL =
  /\b(incorporated|inc|llc|ltd|limited|corp|corporation|co|company|gmbh|ag|plc|sa|bv|pty|oy|ab|group|holdings?|technologies|technology|labs)\b/g;

function companyKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(LEGAL, " ")
    .replace(/^the /, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Whether two company names mean the same company, give or take how they're written:
 * "Acme" and "ACME Corp.", "OpenAI" and "Open AI", "IBM" and "International Business
 * Machines", "Google" and "Google DeepMind". "Acme" and "Globex" aren't.
 */
export function sameCompany(a: string, b: string): boolean {
  const [ka, kb] = [companyKey(a), companyKey(b)];
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const [ca, cb] = [ka.replace(/ /g, ""), kb.replace(/ /g, "")];
  if (ca === cb) return true;
  const short = ca.length <= cb.length ? ca : cb;
  const [shortKey, longKey] = ca.length <= cb.length ? [ka, kb] : [kb, ka];
  if (short.length >= 3 && ` ${longKey} `.includes(` ${shortKey} `)) return true;
  const initials = longKey
    .split(" ")
    .filter((w) => w !== "and" && w !== "of")
    .map((w) => w[0])
    .join("");
  if (short.length >= 2 && initials === short) return true;
  const [wa, wb] = [new Set(ka.split(" ")), new Set(kb.split(" "))];
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared / new Set([...wa, ...wb]).size >= 0.5;
}

/**
 * The company to keep once the job post has been read. A company you typed stays unless
 * the post names a clearly different one; then the post wins, and `changedFrom` says so.
 */
export function chooseCompany(typed: string, found: string): { company: string; changedFrom?: string } {
  const [t, f] = [typed.trim(), found.trim()];
  if (!f) return { company: typed };
  if (!t) return { company: f };
  if (sameCompany(t, f)) return { company: typed };
  return { company: f, changedFrom: t };
}

/* ---------------------------------------------------------------- what a run will do */

export type Prepared = { jobSummary?: JobSummary; companyResearch?: CompanyResearch };

/** Whether a run writes the cover letter: on its own, or alongside the picks. */
export function writesLetter(run: { task: string; plan: readonly AiStep[] }): boolean {
  return run.task === "letter" || run.plan.includes("writing");
}

/** Whether a job summary has anything in it: false when the reader couldn't find the post. */
export function jobRead(job?: JobSummary): job is JobSummary {
  return !!job?.summary.trim();
}

/**
 * Whether the job post needs reading: there's something to read, and it isn't what was read
 * last, or reading it last time found nothing.
 */
export function needsJob(t: Target, r: Prepared): boolean {
  const source = jobSource(t);
  return source !== null && (r.jobSummary?.source !== source || !jobRead(r.jobSummary));
}

/**
 * How long a run can take. Convex stops an action after 10 minutes; a run still "running"
 * after this has died without reporting back, so it's ended and another can start.
 */
export const RUN_TIMEOUT = 12 * 60 * 1000;
export const TIMED_OUT = "AI took too long and stopped. Try again.";

/** The run as it stands: one still "running" past the time limit has died, and shows as failed. */
export function settledRun<R extends { status: "running" | "done" | "error"; startedAt: number; error?: string }>(
  run: R,
  now = Date.now(),
): R {
  return run.status === "running" && now - run.startedAt > RUN_TIMEOUT ? { ...run, status: "error", error: TIMED_OUT } : run;
}

/** Whether the company needs researching: its name changed since, or the post will name it. */
export function needsCompany(t: Target, r: Prepared): boolean {
  if (!t.company.trim()) return needsJob(t, r);
  return !(r.companyResearch && sameCompany(r.companyResearch.name, t.company));
}

/**
 * The steps a run takes. Reading and research need Gemini; without it they're skipped. A
 * resume run `withLetter` writes the cover letter too, while it chooses.
 */
export function planFor(task: "job" | "tailor" | "letter", t: Target, r: Prepared, gemini: boolean, withLetter = false): AiStep[] {
  const plan: AiStep[] = [];
  if (gemini && needsJob(t, r)) plan.push("reading");
  if (gemini && needsCompany(t, r)) plan.push("researching");
  if (task === "tailor") plan.push("choosing");
  if (task === "letter" || (task === "tailor" && withLetter)) plan.push("writing");
  return plan;
}
