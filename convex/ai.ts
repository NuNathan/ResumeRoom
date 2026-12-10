import { v, type Infer } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { DAY, RateLimiter } from "@convex-dev/rate-limiter";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { LIMITS, cleanText, clearLive, getOwned, getProfile, itemBullets, requireUser, resumePicks, toClientItem, touchResume, writePicks } from "./model";
import { RUN_TIMEOUT, TIMED_OUT, chooseCompany, jobUrl, planFor } from "./aiPlan";
import { logRunStart } from "./aiLog";
import { canUseAi, giveBack, takeRuns } from "./billing";
import type { LibraryItem } from "./aiPrompt";
import { UNTITLED, aiLive, cleanMaxPages, aiPick, aiStep, companyResearch, coverLetter, jobSummary, template, type PicksArg } from "./validators";
import { cleanLetter } from "./resumes";
import { KINDS, sectionOrder } from "../lib/kinds";
import { withYourLines } from "../lib/pick";

/*
 * AI runs. A mutation checks the request, works out which agents the run needs and marks
 * the resume as working, then schedules the action in aiRun.ts. The action calls each
 * agent in turn and reports back through the internal mutations below. Progress lives on
 * the resume, so every open tab sees it, and a run keeps going if the page is closed.
 *
 *   readJob      job post reader, then company researcher     (Gemini)
 *   tailor       reading as needed, then the resume picker    (Gemini, then Claude Haiku)
 *                and, if asked, the letter writer at the same time       (and Claude Sonnet)
 *   writeLetter  reading as needed, then the letter writer    (Gemini, then Claude Sonnet)
 *
 * While Claude picks or writes, the action streams what it has so far (a summary of its
 * thinking, and the picks or letter as they come in) to the aiLive table; see `live`.
 */

const rateLimiter = new RateLimiter(components.rateLimiter, {
  // Each run calls models and searches the web, which costs money. Plenty for a day of applying.
  ai: { kind: "token bucket", rate: 40, period: DAY, capacity: 15 },
});


/** An id for one run, so a late answer from an older run can't overwrite a newer one. */
const runId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

type Task = "job" | "tailor" | "letter";

/** Which agents are set up: Gemini reads and researches, Claude picks and writes. */
const keys = () => ({ gemini: !!env.GEMINI_API_KEY, claude: !!env.ANTHROPIC_API_KEY });

/** AI can't start for now: why, for the person. */
type Refusal = { refused: string };
type Begun = { userId: Id<"users">; run: string; gemini: boolean };

async function begin(
  ctx: MutationCtx,
  id: Id<"resumes">,
  task: Task,
  withLetter = false,
): Promise<"off" | "current" | "buy" | Refusal | Begun> {
  const userId = await requireUser(ctx);
  let resume = await getOwned(ctx, userId, "resumes", id);
  const { gemini, claude } = keys();
  if (task === "job" ? !gemini : !claude) return "off" as const;
  // Refusals are answers, not errors: Convex logs every error to the browser's console, and
  // these are everyday. Nothing of this run may be written before them, since an answer isn't
  // rolled back.
  if (resume.ai?.status === "running") {
    if (Date.now() - resume.ai.startedAt < RUN_TIMEOUT)
      return { refused: "AI is already working on this resume. It takes a minute or two." };
    // Out of time, but its `expire` hasn't run yet. End it now, as `expire` would: replaced
    // first, it would never give back what it cost.
    await timeOut(ctx, resume);
    resume = (await ctx.db.get("resumes", id))!;
  }
  // The link only matters when it's what gets read: pasted text is read instead.
  if (!resume.target.posting.trim() && jobUrl(resume.target.url) === null)
    return { refused: "The job post link doesn't look right. Check it, or clear it and paste the post instead." };
  const plan = planFor(task, resume.target, resume, gemini, withLetter);
  if (plan.length === 0) return "current" as const;
  // One AI application: "Let AI choose" costs one and covers the resume's next AI letter. Any
  // rewrite costs another. Reading the job post is part of the application and costs nothing.
  const letterIncluded = !!resume.letterIncluded;
  const cost = task === "tailor" || (task === "letter" && !letterIncluded) ? 1 : 0;
  const allowed = await canUseAi(ctx, userId, cost);
  if (allowed === "buy") return "buy" as const;
  if (!allowed.unlimited) {
    // The last check: a refused limit takes nothing from the bucket.
    const limit = await rateLimiter.limit(ctx, "ai", { key: userId });
    if (!limit.ok) {
      const minutes = Math.max(1, Math.ceil(limit.retryAfter / 60_000));
      return { refused: `You've used AI a lot today. Try again in ${minutes < 90 ? `${minutes} minutes` : `${Math.round(minutes / 60)} hours`}.` };
    }
  }
  const taken = allowed.unlimited ? 0 : await takeRuns(ctx, userId, cost);
  const run = runId();
  await ctx.db.patch("resumes", id, {
    ai: { id: run, task, status: "running", plan, step: plan[0], startedAt: Date.now(), bill: { runs: taken, letterIncluded } },
    letterIncluded: task === "tailor" ? !withLetter : task === "letter" ? false : letterIncluded,
  });
  await clearLive(ctx, id);
  await logRunStart(ctx, resume, run, task, plan);
  // If the run dies without reporting back (a timeout, a restart), end it so the page doesn't
  // wait for it forever.
  await ctx.scheduler.runAfter(RUN_TIMEOUT, internal.ai.expire, { resumeId: id, run });
  return { userId, run, gemini };
}

/** End a run that's still "running" when its time is up. One that finished is left alone. */
export const expire = internalMutation({
  args: { resumeId: v.id("resumes"), run: v.string() },
  returns: v.null(),
  handler: async (ctx, { resumeId, run }) => {
    const resume = await current(ctx, resumeId, run);
    if (resume?.ai) await timeOut(ctx, resume);
    return null;
  },
});

/** End a running run that's out of time, giving back what it cost. */
async function timeOut(ctx: MutationCtx, resume: Doc<"resumes">) {
  const ai = resume.ai!;
  await ctx.db.patch("resumes", resume._id, { ai: { ...ai, status: "error", error: TIMED_OUT } });
  await refund(ctx, resume);
  await clearLive(ctx, resume._id);
  await ctx.runMutation(internal.aiLog.endRun, { resumeId: resume._id, run: ai.id });
}

/**
 * "off" when the agents for this aren't set up; "current" when there's nothing new to read;
 * "buy" when the person needs to buy AI applications (or has none left); `{ refused }` when it can't
 * start for now, with why.
 */
const started = v.union(
  v.literal("started"),
  v.literal("off"),
  v.literal("current"),
  v.literal("buy"),
  /** AI can't start for now, and why, to show the person. */
  v.object({ refused: v.string() }),
);

/** Read the job post (at its link, or as pasted) and research the company. */
export const readJob = mutation({
  args: { id: v.id("resumes") },
  returns: started,
  handler: async (ctx, { id }) => {
    const run = await begin(ctx, id, "job");
    if (typeof run === "string" || "refused" in run) return run;
    await ctx.scheduler.runAfter(0, internal.aiRun.readJob, { userId: run.userId, resumeId: id, run: run.run });
    return "started";
  },
});

/**
 * Let AI choose what goes on this resume. Reads the job and researches the company first
 * if that hasn't been done for this job. Your own picks stay. With `letter`, the cover
 * letter is written at the same time, replacing the current one.
 */
export const tailor = mutation({
  args: { id: v.id("resumes"), letter: v.optional(v.boolean()) },
  returns: started,
  handler: async (ctx, { id, letter = false }) => {
    const run = await begin(ctx, id, "tailor", letter);
    if (typeof run === "string" || "refused" in run) return run;
    await ctx.scheduler.runAfter(0, internal.aiRun.tailor, {
      userId: run.userId,
      resumeId: id,
      run: run.run,
      gemini: run.gemini,
      ...(letter && { letter }),
    });
    return "started";
  },
});

/** Have AI write this resume's cover letter, replacing the current one. */
export const writeLetter = mutation({
  args: { id: v.id("resumes"), notes: v.string() },
  returns: started,
  handler: async (ctx, { id, notes }) => {
    const run = await begin(ctx, id, "letter");
    if (typeof run === "string" || "refused" in run) return run;
    await ctx.scheduler.runAfter(0, internal.aiRun.letter, {
      userId: run.userId,
      resumeId: id,
      run: run.run,
      gemini: run.gemini,
      notes: cleanText(notes, 2000),
    });
    return "started";
  },
});

/**
 * What the running AI run on this resume has so far, or null when nothing's running. Only
 * subscribed to while a run is on, so its frequent changes don't reload anything else.
 */
export const live = query({
  args: { id: v.id("resumes") },
  returns: v.union(v.null(), v.object(aiLive)),
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    const resume = await ctx.db.get("resumes", id);
    if (userId === null || !resume || resume.userId !== userId || resume.ai?.status !== "running") return null;
    const row = await ctx.db
      .query("aiLive")
      .withIndex("by_resumeId", (q) => q.eq("resumeId", id))
      .unique();
    if (!row || row.run !== resume.ai.id) return null;
    return {
      run: row.run,
      thinking: row.thinking,
      ...(row.letterThinking !== undefined && { letterThinking: row.letterThinking }),
      ...(row.picks && { picks: row.picks }),
      ...(row.template && { template: row.template }),
      ...(row.letter && { letter: row.letter }),
    };
  },
});

/* ---------------------------------------------------------------- for the action */

/** The resume, its library and the applicant's name, or null if the run was replaced or the resume deleted. */
export const context = internalQuery({
  args: { userId: v.id("users"), resumeId: v.id("resumes"), run: v.string() },
  handler: async (ctx, { userId, resumeId, run }) => {
    const resume = await ctx.db.get("resumes", resumeId);
    if (!resume || resume.userId !== userId || resume.ai?.id !== run) return null;
    const [profile, items, bullets, picks] = await Promise.all([
      getProfile(ctx, userId),
      ctx.db
        .query("items")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .take(LIMITS.items),
      ctx.db
        .query("bullets")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .take(LIMITS.bullets),
      resumePicks(ctx, resumeId),
    ]);
    const byItem = new Map<Id<"items">, Doc<"bullets">[]>();
    for (const b of bullets) byItem.set(b.itemId, [...(byItem.get(b.itemId) ?? []), b]);
    for (const list of byItem.values()) list.sort((a, b) => a.order - b.order);
    return {
      name: profile?.name ?? "",
      target: resume.target,
      jobSummary: resume.jobSummary,
      companyResearch: resume.companyResearch,
      letter: resume.letter,
      maxPages: cleanMaxPages(resume.maxPages ?? 1),
      template: resume.template,
      letterTemplate: resume.letterTemplate ?? resume.template,
      size: resume.size,
      autoFit: resume.autoFit !== false,
      paper: resume.paper,
      // Section names in the order they print, for planning where pages end.
      order: sectionOrder(resume).map((k) => KINDS[k].label),
      items: items.map((i) => toClientItem(i, byItem.get(i._id) ?? []) as LibraryItem),
      picks: picks.map((p) => ({ itemId: p.itemId, by: p.by, bullets: p.bullets, yours: p.yours })),
    };
  },
});

/** The resume, if this run is still the current one. */
/** A failed run costs nothing: give back its run, and the letter the resume had included. */
async function refund(ctx: MutationCtx, resume: Doc<"resumes">) {
  const bill = resume.ai?.bill;
  if (!bill) return;
  await giveBack(ctx, resume.userId, bill.runs, resume.ai!.startedAt);
  await ctx.db.patch("resumes", resume._id, { letterIncluded: bill.letterIncluded });
}

async function current(ctx: MutationCtx, resumeId: Id<"resumes">, run: string): Promise<Doc<"resumes"> | null> {
  const resume = await ctx.db.get("resumes", resumeId);
  return resume && resume.ai?.id === run && resume.ai.status === "running" ? resume : null;
}

/** Where the run is: the step it's on, one running alongside it, and the company it's researching. */
export const step = internalMutation({
  args: {
    resumeId: v.id("resumes"),
    run: v.string(),
    step: aiStep,
    alongside: v.optional(aiStep),
    company: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { resumeId, run, step, alongside, company }) => {
    const resume = await current(ctx, resumeId, run);
    if (!resume?.ai) return null;
    // Cleared first, so a step that's finished alongside doesn't linger.
    const ai = { ...resume.ai, step };
    delete ai.alongside;
    if (alongside) ai.alongside = alongside;
    const name = cleanText(company ?? "", 300).trim();
    if (name) ai.company = name;
    await ctx.db.patch("resumes", resumeId, { ai });
    return null;
  },
});

/**
 * Keep what the run has so far. Returns false once the run is no longer wanted (another
 * replaced it, or the resume was deleted), so the action can stop paying for it.
 */
export const stream = internalMutation({
  args: {
    resumeId: v.id("resumes"),
    run: v.string(),
    thinking: v.optional(v.string()),
    letterThinking: v.optional(v.string()),
    picks: v.optional(v.array(aiPick)),
    template: v.optional(template),
    letter: v.optional(coverLetter),
  },
  returns: v.boolean(),
  handler: async (ctx, { resumeId, run, thinking, letterThinking, picks, template, letter }) => {
    if (!(await current(ctx, resumeId, run))) return false;
    const patch = {
      ...(thinking !== undefined && { thinking: thinking.slice(-LIVE_THINKING) }),
      ...(letterThinking !== undefined && { letterThinking: letterThinking.slice(-LIVE_THINKING) }),
      ...(picks && { picks }),
      ...(template && { template }),
      ...(letter && { letter }),
    };
    const row = await ctx.db
      .query("aiLive")
      .withIndex("by_resumeId", (q) => q.eq("resumeId", resumeId))
      .unique();
    if (row?.run === run) await ctx.db.patch("aiLive", row._id, patch);
    else {
      if (row) await ctx.db.delete("aiLive", row._id);
      await ctx.db.insert("aiLive", { resumeId, run, thinking: "", ...patch });
    }
    return true;
  },
});

/** How much of the thinking summary is kept: the latest of it is what's shown. */
const LIVE_THINKING = 6000;

export const fail = internalMutation({
  args: { resumeId: v.id("resumes"), run: v.string(), error: v.string() },
  returns: v.null(),
  handler: async (ctx, { resumeId, run, error }) => {
    const resume = await current(ctx, resumeId, run);
    if (!resume?.ai) return null;
    await ctx.db.patch("resumes", resumeId, { ai: { ...resume.ai, status: "error", error } });
    await refund(ctx, resume);
    await clearLive(ctx, resumeId);
    return null;
  },
});

/** End a run whose results are saved: one that only read the job, or picked and wrote at once. */
export const finish = internalMutation({
  args: { resumeId: v.id("resumes"), run: v.string(), note: v.optional(v.string()), letterError: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { resumeId, run, note, letterError }) => {
    const resume = await current(ctx, resumeId, run);
    if (!resume?.ai) return null;
    await ctx.db.patch("resumes", resumeId, {
      ai: {
        ...resume.ai,
        status: "done",
        ...(note && { note: cleanText(note, 600) }),
        ...(letterError && { letterError: cleanText(letterError, 600) }),
      },
      // The picks came but the letter paid for with them didn't: the next AI letter is still included.
      ...(letterError && { letterIncluded: true }),
    });
    await clearLive(ctx, resumeId);
    return null;
  },
});

/**
 * Keep the job post reader's summary. An empty job title or company is filled in from the
 * post. A company you typed stays, unless the post names a clearly different one; then the
 * post's wins and the summary says what changed. A title that was made from the old job
 * details follows the new ones. Returns the job title and company as they now are.
 */
export const saveJob = internalMutation({
  args: {
    resumeId: v.id("resumes"),
    run: v.string(),
    summary: jobSummary,
    found: v.optional(v.object({ role: v.string(), company: v.string() })),
  },
  returns: v.union(v.null(), v.object({ role: v.string(), company: v.string() })),
  handler: async (ctx, { resumeId, run, summary, found }) => {
    const resume = await current(ctx, resumeId, run);
    if (!resume) return null;
    const t = resume.target;
    const role = t.role.trim() ? t.role : cleanText(found?.role.trim() ?? "", 300);
    const { company, changedFrom } = chooseCompany(t.company, cleanText(found?.company ?? "", 300));
    const note = changedFrom
      ? `The job post is from ${company}, not ${changedFrom}, so the company was changed. Change it back in the job details if that's wrong.`
      : summary.note;
    const autoTitle = (r: string, c: string) => [c.trim(), r.trim()].filter(Boolean).join(", ");
    const retitle = resume.title === UNTITLED || resume.title === autoTitle(t.role, t.company);
    await ctx.db.patch("resumes", resumeId, {
      target: { ...t, role, company },
      jobSummary: { ...summary, ...(note && { note }) },
      ...(retitle && autoTitle(role, company) && { title: autoTitle(role, company) }),
    });
    return { role, company };
  },
});

export const saveCompany = internalMutation({
  args: { resumeId: v.id("resumes"), run: v.string(), research: companyResearch },
  returns: v.null(),
  handler: async (ctx, { resumeId, run, research }) => {
    if (await current(ctx, resumeId, run)) await ctx.db.patch("resumes", resumeId, { companyResearch: research });
    return null;
  },
});

/**
 * Put AI's picks on the resume. Your own picks stay as they are; earlier AI picks are
 * replaced. Items or lines deleted while AI was working are skipped.
 */
/** The AI's picks in place of its earlier ones, yours kept, and the style it switched to, if it did. */
async function putPicks(
  ctx: MutationCtx,
  userId: Id<"users">,
  resumeId: Id<"resumes">,
  picks: Infer<typeof aiPick>[],
  style?: Infer<typeof template>,
) {
  const before = await resumePicks(ctx, resumeId);
  const theirs = before.filter((p) => p.by === "you");
  const mine = new Set(theirs.map((p) => p.itemId));
  // Earlier AI picks go, except lines you added under them (lib/pick.ts withYourLines).
  const old = new Map(before.filter((p) => p.by === "ai").map((p) => [p.itemId, p]));
  const fresh = new Map(picks.filter((p) => !mine.has(p.itemId)).map((p) => [p.itemId, p]));
  const next: PicksArg = [];
  for (const itemId of new Set([...fresh.keys(), ...[...old.values()].filter((p) => p.yours?.length).map((p) => p.itemId)])) {
    const item = await ctx.db.get("items", itemId);
    if (!item || item.userId !== userId) continue;
    const order = (await itemBullets(ctx, itemId)).map((b) => b._id);
    const p = fresh.get(itemId);
    const kept = withYourLines(old.get(itemId), p && { reason: p.reason, bullets: p.bullets?.filter((b) => order.includes(b)) }, order);
    if (kept) next.push({ itemId, ...kept });
  }
  await writePicks(ctx, userId, resumeId, [
    ...next,
    ...theirs.map((p) => ({ itemId: p.itemId, by: p.by, bullets: p.bullets, reason: p.reason })),
  ]);
  if (style) await ctx.db.patch("resumes", resumeId, { template: style });
  await touchResume(ctx, resumeId);
}

const pickArgs = {
  userId: v.id("users"),
  resumeId: v.id("resumes"),
  run: v.string(),
  picks: v.array(aiPick),
  /** The style the picker switched to, if it did. */
  template: v.optional(template),
};

/** The picks and how AI went about them, ending the run. */
export const finishTailor = internalMutation({
  args: { ...pickArgs, approach: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, resumeId, run, picks, template, approach }) => {
    const resume = await current(ctx, resumeId, run);
    if (!resume || resume.userId !== userId || !resume.ai) return null;
    await putPicks(ctx, userId, resumeId, picks, template);
    await ctx.db.patch("resumes", resumeId, { ai: { ...resume.ai, status: "done", note: cleanText(approach, 600) } });
    await clearLive(ctx, resumeId);
    return null;
  },
});

/**
 * The picks, while the letter is still being written. They replace the ones streamed so far,
 * so the page shows what was saved.
 */
export const savePicks = internalMutation({
  args: pickArgs,
  returns: v.null(),
  handler: async (ctx, { userId, resumeId, run, picks, template }) => {
    const resume = await current(ctx, resumeId, run);
    if (!resume || resume.userId !== userId) return null;
    await putPicks(ctx, userId, resumeId, picks, template);
    const row = await ctx.db
      .query("aiLive")
      .withIndex("by_resumeId", (q) => q.eq("resumeId", resumeId))
      .unique();
    if (row?.run === run) await ctx.db.patch("aiLive", row._id, { picks: undefined, thinking: "" });
    return null;
  },
});

/** The letter, ending the run. */
export const finishLetter = internalMutation({
  args: { resumeId: v.id("resumes"), run: v.string(), letter: coverLetter, note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { resumeId, run, letter, note }) => {
    const resume = await current(ctx, resumeId, run);
    if (!resume?.ai) return null;
    await ctx.db.patch("resumes", resumeId, {
      letter: cleanLetter(letter),
      // What was missed on the way, like a job post that couldn't be read.
      ai: { ...resume.ai, status: "done", ...(note && { note: cleanText(note, 600) }) },
    });
    await clearLive(ctx, resumeId);
    await touchResume(ctx, resumeId);
    return null;
  },
});

/** The letter, from a run that also picks; `finish` ends it. */
export const saveLetter = internalMutation({
  args: { resumeId: v.id("resumes"), run: v.string(), letter: coverLetter },
  returns: v.null(),
  handler: async (ctx, { resumeId, run, letter }) => {
    if (!(await current(ctx, resumeId, run))) return null;
    await ctx.db.patch("resumes", resumeId, { letter: cleanLetter(letter) });
    await touchResume(ctx, resumeId);
    return null;
  },
});
