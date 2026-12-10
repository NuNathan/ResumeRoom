import { v, type Infer } from "convex/values";

/** "YYYY-MM". */
const month = v.string();
/** A month, or null for "present". Missing means no end date. */
const endMonth = v.optional(v.union(v.string(), v.null()));
const tags = v.array(v.string());

/*
 * Library item fields, one object per kind. Bullets are not here: they live in the
 * `bullets` table so resumes can reference single lines.
 */
export const experienceData = v.object({
  kind: v.literal("experience"),
  tags,
  role: v.string(),
  org: v.string(),
  location: v.optional(v.string()),
  start: month,
  end: endMonth,
});
export const volunteeringData = v.object({
  kind: v.literal("volunteering"),
  tags,
  role: v.string(),
  org: v.string(),
  location: v.optional(v.string()),
  start: month,
  end: endMonth,
});
export const projectData = v.object({
  kind: v.literal("project"),
  tags,
  name: v.string(),
  subtitle: v.optional(v.string()),
  url: v.optional(v.string()),
  start: v.optional(month),
  end: endMonth,
});
export const educationData = v.object({
  kind: v.literal("education"),
  tags,
  school: v.string(),
  degree: v.string(),
  major: v.optional(v.string()),
  location: v.optional(v.string()),
  start: v.optional(month),
  end: endMonth,
});
export const skillData = v.object({ kind: v.literal("skill"), tags, name: v.string(), group: v.string() });
export const linkData = v.object({ kind: v.literal("link"), tags, label: v.string(), url: v.string() });
export const certificationData = v.object({
  kind: v.literal("certification"),
  tags,
  name: v.string(),
  issuer: v.string(),
  date: v.optional(month),
  url: v.optional(v.string()),
});
export const achievementData = v.object({
  kind: v.literal("achievement"),
  tags,
  title: v.string(),
  issuer: v.optional(v.string()),
  date: v.optional(month),
  detail: v.optional(v.string()),
});
export const summaryData = v.object({ kind: v.literal("summary"), tags, label: v.string(), text: v.string() });

export const itemData = v.union(
  experienceData,
  volunteeringData,
  projectData,
  educationData,
  skillData,
  linkData,
  certificationData,
  achievementData,
  summaryData,
);
export type ItemData = Infer<typeof itemData>;

/** Kinds that carry bullet lines. */
export const BULLET_KINDS = new Set<ItemData["kind"]>(["experience", "volunteering", "project", "education"]);

export const pickedBy = v.union(v.literal("you"), v.literal("ai"));
export const template = v.union(v.literal("classic"), v.literal("modern"), v.literal("compact"));
export const paper = v.union(v.literal("letter"), v.literal("a4"));

/** The most pages a resume may run to. */
export const MAX_PAGES = 3;
/** How many pages a resume may run to, 1 to MAX_PAGES. Missing: one. */
export const maxPages = v.optional(v.number());

/** A resume's text, spacing and margins, each as a share of its style's own (lib/size.ts). */
export const sheetSize = v.object({ font: v.number(), spacing: v.number(), margin: v.number() });

/** Contact details from the profile a resume can leave off. Links are picked like other items. */
export const contactField = v.union(v.literal("email"), v.literal("phone"));
/** The contact details a resume leaves off. Missing: it prints them all. */
export const hideContact = v.optional(v.array(contactField));

export function cleanHideContact(hide: Infer<typeof hideContact>) {
  return hide && [...new Set(hide)];
}
/** A page limit as sent, made whole and in range. */
export const cleanMaxPages = (n: number) => Math.min(MAX_PAGES, Math.max(1, Math.round(n) || 1));
export const target = v.object({
  role: v.string(),
  company: v.string(),
  posting: v.string(),
  /** Link to the job post online. AI reads it. */
  url: v.optional(v.string()),
});

/** Title of a resume started from a job post link alone; AI renames it once it knows the job. */
export const UNTITLED = "New application";

/** A page someone can open to check what AI read. */
const source = v.object({ title: v.string(), url: v.string() });

/** What the job post agent read: a summary of the post. */
export const jobSummary = v.object({
  /** What was read: the link, or "text:" and a hash of the pasted post. Read again when it changes. */
  source: v.string(),
  /** A short paragraph: the role, the team, what the work is. */
  summary: v.string(),
  responsibilities: v.array(v.string()),
  /** What they ask for, must-haves first. */
  requirements: v.array(v.string()),
  niceToHave: v.array(v.string()),
  /** Skills, tools and phrases worth echoing. */
  keywords: v.array(v.string()),
  location: v.optional(v.string()),
  /** Something the person should know: the link couldn't be opened, or the company was changed. */
  note: v.optional(v.string()),
  at: v.number(),
});
export type JobSummary = Infer<typeof jobSummary>;

/** What the company research agent found. */
export const companyResearch = v.object({
  /** The company this is about, as it was named when researched. Researched again if that changes. */
  name: v.string(),
  /** Two or three sentences: what it does, for whom, where it's headed. */
  summary: v.string(),
  /** Mission and values, in its own words where possible. */
  values: v.array(v.string()),
  /** Products, recent news, how the team works: facts a cover letter could use. */
  notes: v.array(v.string()),
  sources: v.array(source),
  at: v.number(),
});
export type CompanyResearch = Infer<typeof companyResearch>;

/** One agent's step in a run, for the progress list. */
export const aiStep = v.union(
  v.literal("reading"),
  v.literal("researching"),
  v.literal("choosing"),
  v.literal("writing"),
);
export type AiStep = Infer<typeof aiStep>;

/**
 * The latest AI run on a resume: reading the job (the post, then the company), choosing
 * what goes on the resume (reading first when needed), or writing the cover letter.
 */
export const aiRun = v.object({
  id: v.string(),
  task: v.union(v.literal("job"), v.literal("tailor"), v.literal("letter")),
  status: v.union(v.literal("running"), v.literal("done"), v.literal("error")),
  /** The steps this run takes, in order. */
  plan: v.array(aiStep),
  /** The step it's on: the first, if two are under way. */
  step: aiStep,
  /** A later step running at the same time, like researching the company while the post is still being read. */
  alongside: v.optional(aiStep),
  /** The company being researched, once it's known: typed, or found in the post. */
  company: v.optional(v.string()),
  /** What went wrong, in words meant for people. */
  error: v.optional(v.string()),
  /** What the run has to say when it's done, like why AI chose what it chose. */
  note: v.optional(v.string()),
  /** Why the cover letter written alongside the picks didn't come, when it didn't. */
  letterError: v.optional(v.string()),
  startedAt: v.number(),
  /**
   * What the run cost: the AI applications taken from the plan, and whether the resume had a
   * letter included beforehand. A run that fails gives both back.
   */
  bill: v.optional(v.object({ runs: v.number(), letterIncluded: v.boolean() })),
});
export type AiRun = Infer<typeof aiRun>;

/** A cover letter for one application. */
export const coverLetter = v.object({ to: v.string(), greeting: v.string(), body: v.string(), closing: v.string() });

/** One item AI chose, with the lines it kept (missing: every line) and why. */
export const aiPick = v.object({
  itemId: v.id("items"),
  bullets: v.optional(v.array(v.id("bullets"))),
  reason: v.string(),
});

/**
 * What a running AI run has so far: a summary of its thinking, and the picks or the letter
 * as they come in. Shown while it works; gone when it ends.
 */
export const aiLive = {
  run: v.string(),
  /** The resume picker's thinking summary, the latest of it. */
  thinking: v.string(),
  /** The letter writer's, kept apart since the two can work at once. */
  letterThinking: v.optional(v.string()),
  picks: v.optional(v.array(aiPick)),
  /** The style the picker switched to, once it has said so. */
  template: v.optional(template),
  letter: v.optional(coverLetter),
};

/* ---------------------------------------------------------------- AI run log */

/** Which agent made a model call. */
export const aiAgent = v.union(v.literal("reader"), v.literal("researcher"), v.literal("picker"), v.literal("writer"));
export type AiAgent = Infer<typeof aiAgent>;

/** What a run, or one model call, used. Costs are estimates from list prices (convex/aiCost.ts). */
export const aiUsage = {
  /** Prompt tokens at the full rate: not read from or written to the cache. */
  inputTokens: v.number(),
  /** Generated tokens, thinking included. */
  outputTokens: v.number(),
  /** Of those, thinking. */
  thinkingTokens: v.number(),
  /** Prompt tokens read from the cache (cheaper). */
  cacheReadTokens: v.number(),
  /** Prompt tokens written to the cache (dearer, once). */
  cacheWriteTokens: v.number(),
  /** Web searches the model ran (Gemini's Google Search grounding; billed per search). */
  searches: v.number(),
  /** Estimated cost in US dollars; calls to a model with no price on file add nothing. */
  costUsd: v.number(),
};

/** One call to a model, however it ended. */
export const aiCallLog = {
  userId: v.id("users"),
  resumeId: v.id("resumes"),
  run: v.string(),
  agent: aiAgent,
  provider: v.union(v.literal("anthropic"), v.literal("gemini")),
  /** The model asked for. */
  model: v.string(),
  /** The model that answered, when the provider says: a version name, or a refusal fallback. */
  servedBy: v.optional(v.string()),
  /** Set when Sonnet declined and a fallback model finished the answer. */
  fellBack: v.optional(v.boolean()),
  /** Why this call was made again, like asking Gemini without structured output. */
  retry: v.optional(v.string()),
  status: v.union(v.literal("ok"), v.literal("refused"), v.literal("error"), v.literal("stopped")),
  error: v.optional(v.string()),
  stopReason: v.optional(v.string()),
  startedAt: v.number(),
  /** From the request to the first thinking or text, for streamed calls. */
  firstTokenMs: v.optional(v.number()),
  durationMs: v.number(),
  /** Pages Gemini opened through URL context. */
  urlsRead: v.optional(v.number()),
  /** False when the model has no price on file, so `costUsd` is 0. */
  priced: v.boolean(),
  ...aiUsage,
};

/** Kinds that print as their own section (summary and links go in the header). */
export const sectionKind = v.union(
  v.literal("skill"),
  v.literal("education"),
  v.literal("experience"),
  v.literal("project"),
  v.literal("certification"),
  v.literal("achievement"),
  v.literal("volunteering"),
);
/** The order a resume's sections print in. Missing: the default order. */
export const sections = v.optional(v.array(sectionKind));

/** A resume's picks as the client sends them: item id to pick. */
export const picksArg = v.array(
  v.object({
    itemId: v.id("items"),
    by: pickedBy,
    /** Picked bullet ids. Missing means every bullet. */
    bullets: v.optional(v.array(v.id("bullets"))),
    /** Lines under an AI pick that you added yourself. */
    yours: v.optional(v.array(v.id("bullets"))),
    reason: v.optional(v.string()),
  }),
);
export type PicksArg = Infer<typeof picksArg>;

/** A Stripe subscription's status, as Stripe names it. */
export const subscriptionStatus = v.union(
  v.literal("incomplete"),
  v.literal("incomplete_expired"),
  v.literal("trialing"),
  v.literal("active"),
  v.literal("past_due"),
  v.literal("canceled"),
  v.literal("unpaid"),
  v.literal("paused"),
);
