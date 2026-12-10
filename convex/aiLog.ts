import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { aiCallLog } from "./validators";

/*
 * A log of AI runs and each call they made to a model: tokens, cache use, searches, time and
 * an estimated cost. Kept for looking into what runs cost, in the Convex dashboard's Data
 * tab (tables aiRunLogs and aiCallLogs) or with `npx convex run aiLog:recent`. Nothing here
 * is shown in the app, and nothing a run found is copied: that stays on the resume.
 */

/** Start a run's log, in the mutation that starts the run. */
export async function logRunStart(ctx: MutationCtx, resume: Doc<"resumes">, run: string, task: Doc<"aiRunLogs">["task"], plan: Doc<"aiRunLogs">["plan"]) {
  const t = resume.target;
  await ctx.db.insert("aiRunLogs", {
    userId: resume.userId,
    resumeId: resume._id,
    run,
    task,
    plan,
    job: { role: t.role, company: t.company, ...(t.url?.trim() && { url: t.url.trim() }), pasted: !!t.posting.trim() },
    status: "running",
    startedAt: Date.now(),
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    searches: 0,
    costUsd: 0,
  });
}

async function runLog(ctx: MutationCtx, run: string) {
  return await ctx.db
    .query("aiRunLogs")
    .withIndex("by_run", (q) => q.eq("run", run))
    .unique();
}

/** Log one model call, and add it to its run's totals. */
export const call = internalMutation({
  args: aiCallLog,
  returns: v.null(),
  handler: async (ctx, entry) => {
    await ctx.db.insert("aiCallLogs", entry);
    const log = await runLog(ctx, entry.run);
    if (!log) return null;
    await ctx.db.patch("aiRunLogs", log._id, {
      calls: log.calls + 1,
      inputTokens: log.inputTokens + entry.inputTokens,
      outputTokens: log.outputTokens + entry.outputTokens,
      thinkingTokens: log.thinkingTokens + entry.thinkingTokens,
      cacheReadTokens: log.cacheReadTokens + entry.cacheReadTokens,
      cacheWriteTokens: log.cacheWriteTokens + entry.cacheWriteTokens,
      searches: log.searches + entry.searches,
      costUsd: log.costUsd + entry.costUsd,
    });
    return null;
  },
});

/**
 * Close a run's log once its action is over: done or failed as the resume says, or stopped
 * if it was replaced or the resume deleted along the way.
 */
export const endRun = internalMutation({
  args: { resumeId: v.id("resumes"), run: v.string() },
  returns: v.null(),
  handler: async (ctx, { resumeId, run }) => {
    const log = await runLog(ctx, run);
    if (!log || log.status !== "running") return null;
    const ai = (await ctx.db.get("resumes", resumeId))?.ai;
    const mine = ai?.id === run && ai.status !== "running" ? ai : undefined;
    const endedAt = Date.now();
    await ctx.db.patch("aiRunLogs", log._id, {
      status: mine?.status ?? "stopped",
      ...(mine?.error && { error: mine.error }),
      ...(mine?.letterError && { letterError: mine.letterError }),
      endedAt,
      durationMs: endedAt - log.startedAt,
    });
    return null;
  },
});

const runWithCalls = async (ctx: QueryCtx, log: Doc<"aiRunLogs">) => ({
  ...log,
  callLog: await ctx.db
    .query("aiCallLogs")
    .withIndex("by_run", (q) => q.eq("run", log.run))
    .take(50),
});

/**
 * The latest runs, newest first, each with its calls. Filter to one person or one resume.
 *
 *   npx convex run aiLog:recent '{"limit": 5}'
 */
export const recent = internalQuery({
  args: { limit: v.optional(v.number()), userId: v.optional(v.id("users")), resumeId: v.optional(v.id("resumes")) },
  handler: async (ctx, { limit = 20, userId, resumeId }) => {
    const n = Math.min(100, Math.max(1, Math.round(limit)));
    const logs = resumeId
      ? await ctx.db.query("aiRunLogs").withIndex("by_resumeId", (q) => q.eq("resumeId", resumeId)).order("desc").take(n)
      : userId
        ? await ctx.db.query("aiRunLogs").withIndex("by_userId", (q) => q.eq("userId", userId)).order("desc").take(n)
        : await ctx.db.query("aiRunLogs").order("desc").take(n);
    return await Promise.all(logs.map((log) => runWithCalls(ctx, log)));
  },
});
