import { ConvexError, v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  cleanHideContact,
  cleanMaxPages,
  companyResearch,
  coverLetter,
  hideContact,
  jobSummary,
  maxPages,
  paper,
  pickedBy,
  picksArg,
  sections,
  sheetSize,
  target,
  template,
} from "./validators";
import { cleanSize } from "../lib/size";
import { LIMITS, cleanText, clearLive, getOwned, getProfile, requireUser, resumePicks, touchResume, writePicks } from "./model";

/*
 * A resume stores only what it's for and what it picks. Its text comes from the library
 * when it's shown, so library edits flow into every resume.
 */

type ClientPick = { by: "you" | "ai"; bullets?: Id<"bullets">[]; yours?: Id<"bullets">[]; reason?: string };

/** The signed-in user's resumes, most recently edited first, each with its picks. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const [resumes, picks] = await Promise.all([
      ctx.db
        .query("resumes")
        .withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", userId))
        .order("desc")
        .take(LIMITS.resumes),
      ctx.db
        .query("picks")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .take(LIMITS.picks),
    ]);
    const byResume = new Map<Id<"resumes">, Record<Id<"items">, ClientPick>>();
    for (const p of picks) {
      const record = byResume.get(p.resumeId) ?? {};
      record[p.itemId] = { by: p.by, bullets: p.bullets, yours: p.yours, reason: p.reason };
      byResume.set(p.resumeId, record);
    }
    return resumes.map((r) => ({
      id: r._id,
      title: r.title,
      target: r.target,
      template: r.template,
      paper: r.paper,
      maxPages: r.maxPages,
      sections: r.sections,
      hideContact: r.hideContact,
      letterTemplate: r.letterTemplate,
      size: r.size,
      autoFit: r.autoFit,
      letter: r.letter,
      jobSummary: r.jobSummary,
      companyResearch: r.companyResearch,
      ai: r.ai,
      picks: byResume.get(r._id) ?? {},
      createdAt: r._creationTime,
      updatedAt: r.updatedAt,
    }));
  },
});

export const cleanLetter = (l: Doc<"resumes">["letter"]) =>
  l && {
    to: cleanText(l.to, 500),
    greeting: cleanText(l.greeting, 300),
    body: cleanText(l.body, 20_000),
    closing: cleanText(l.closing, 300),
  };

/** Repeats dropped; the validator already allows only section kinds. */
const cleanSections = <T>(list: T[] | undefined) => (list ? [...new Set(list)] : undefined);

const MAX_POSTING = 50_000;
const cleanTarget = (t: Doc<"resumes">["target"]) => ({
  role: cleanText(t.role, 300),
  company: cleanText(t.company, 300),
  posting: cleanText(t.posting, MAX_POSTING),
  // Kept as typed, so the field doesn't change under the cursor; checked when AI opens it.
  ...(t.url?.trim() && { url: cleanText(t.url, 2000) }),
});

export const create = mutation({
  args: {
    title: v.string(),
    target,
    template: v.optional(template),
    paper: v.optional(paper),
    maxPages,
    sections,
    hideContact,
    letterTemplate: v.optional(template),
    size: v.optional(sheetSize),
    autoFit: v.optional(v.boolean()),
    picks: v.optional(picksArg),
  },
  returns: v.id("resumes"),
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const id = await ctx.db.insert("resumes", {
      userId,
      title: cleanText(args.title, 300),
      target: cleanTarget(args.target),
      template: args.template ?? "classic",
      paper: args.paper ?? "letter",
      ...(args.maxPages !== undefined && { maxPages: cleanMaxPages(args.maxPages) }),
      sections: cleanSections(args.sections),
      ...(args.hideContact !== undefined && { hideContact: cleanHideContact(args.hideContact) }),
      ...(args.letterTemplate !== undefined && { letterTemplate: args.letterTemplate }),
      ...(args.size !== undefined && { size: cleanSize(args.size) }),
      ...(args.autoFit !== undefined && { autoFit: args.autoFit }),
      updatedAt: Date.now(),
    });
    if (args.picks) await writePicks(ctx, userId, id, args.picks);
    return id;
  },
});

/** Change a resume's settings. Fields left out stay as they are. */
export const update = mutation({
  args: {
    id: v.id("resumes"),
    title: v.optional(v.string()),
    target: v.optional(target),
    template: v.optional(template),
    paper: v.optional(paper),
    maxPages,
    sections,
    hideContact,
    letterTemplate: v.optional(template),
    size: v.optional(sheetSize),
    autoFit: v.optional(v.boolean()),
    /** The cover letter, or null to remove it. */
    letter: v.optional(v.union(coverLetter, v.null())),
  },
  returns: v.null(),
  handler: async (ctx, { id, letter, ...fields }) => {
    const userId = await requireUser(ctx);
    await getOwned(ctx, userId, "resumes", id);
    const sizeOnly = letter === undefined && Object.entries(fields).every(([k, v]) => k === "size" || v === undefined);
    // patch() removes a field set to undefined, so only name the fields that were sent.
    await ctx.db.patch("resumes", id, {
      ...fields,
      ...(fields.title !== undefined && { title: cleanText(fields.title, 300) }),
      ...(fields.target !== undefined && { target: cleanTarget(fields.target) }),
      ...(fields.sections !== undefined && { sections: cleanSections(fields.sections) }),
      ...(fields.maxPages !== undefined && { maxPages: cleanMaxPages(fields.maxPages) }),
      ...(fields.hideContact !== undefined && { hideContact: cleanHideContact(fields.hideContact) }),
      ...(fields.size !== undefined && { size: cleanSize(fields.size) }),
      // Null removes the letter: patch() deletes a field set to undefined.
      ...(letter !== undefined && { letter: letter === null ? undefined : cleanLetter(letter) }),
      // Fitting saves the size it found on its own: that alone isn't an edit to move it up the list.
      ...(!sizeOnly && { updatedAt: Date.now() }),
    });
    return null;
  },
});

/** Replace everything a resume picks. Used for every pick change, AI picks and undo. */
export const setPicks = mutation({
  args: { id: v.id("resumes"), picks: picksArg },
  returns: v.null(),
  handler: async (ctx, { id, picks }) => {
    const userId = await requireUser(ctx);
    await getOwned(ctx, userId, "resumes", id);
    await writePicks(ctx, userId, id, picks);
    await touchResume(ctx, id);
    return null;
  },
});

export const duplicate = mutation({
  args: { id: v.id("resumes") },
  returns: v.id("resumes"),
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const src = await getOwned(ctx, userId, "resumes", id);
    const copy = await ctx.db.insert("resumes", {
      userId,
      title: `${src.title} (copy)`,
      target: src.target,
      template: src.template,
      paper: src.paper,
      maxPages: src.maxPages,
      sections: src.sections,
      hideContact: src.hideContact,
      letterTemplate: src.letterTemplate,
      size: src.size,
      autoFit: src.autoFit,
      letter: src.letter,
      jobSummary: src.jobSummary,
      companyResearch: src.companyResearch,
      updatedAt: Date.now(),
    });
    for (const p of await resumePicks(ctx, id)) {
      await ctx.db.insert("picks", {
        userId,
        resumeId: copy,
        itemId: p.itemId,
        by: p.by,
        bullets: p.bullets,
        yours: p.yours,
        reason: p.reason,
      });
    }
    return copy;
  },
});

const removedResume = v.object({
  title: v.string(),
  target,
  template,
  paper,
  maxPages,
  sections,
  hideContact,
  letterTemplate: v.optional(template),
  size: v.optional(sheetSize),
  autoFit: v.optional(v.boolean()),
  letter: v.optional(coverLetter),
  jobSummary: v.optional(jobSummary),
  companyResearch: v.optional(companyResearch),
  wasDefault: v.boolean(),
  picks: v.array(
    v.object({
      itemId: v.id("items"),
      by: pickedBy,
      bullets: v.optional(v.array(v.id("bullets"))),
      yours: v.optional(v.array(v.id("bullets"))),
      reason: v.optional(v.string()),
    }),
  ),
});

/** Delete a resume. Returns what `restore` needs to undo it. The library is untouched. */
export const remove = mutation({
  args: { id: v.id("resumes") },
  returns: removedResume,
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const r = await getOwned(ctx, userId, "resumes", id);
    const picks = await resumePicks(ctx, id);
    for (const p of picks) await ctx.db.delete("picks", p._id);
    await clearLive(ctx, id);
    const profile = await getProfile(ctx, userId);
    const wasDefault = profile?.defaultResumeId === id;
    if (profile && wasDefault) await ctx.db.patch("profiles", profile._id, { defaultResumeId: undefined });
    await ctx.db.delete("resumes", id);
    return {
      title: r.title,
      target: r.target,
      template: r.template,
      paper: r.paper,
      maxPages: r.maxPages,
      sections: r.sections,
      hideContact: r.hideContact,
      letterTemplate: r.letterTemplate,
      size: r.size,
      autoFit: r.autoFit,
      letter: r.letter,
      jobSummary: r.jobSummary,
      companyResearch: r.companyResearch,
      wasDefault,
      picks: picks.map((p) => ({ itemId: p.itemId, by: p.by, bullets: p.bullets, yours: p.yours, reason: p.reason })),
    };
  },
});

/** Undo `remove`. Picks of items deleted since are skipped. */
export const restore = mutation({
  args: { removed: removedResume },
  returns: v.id("resumes"),
  handler: async (ctx, { removed }) => {
    const userId = await requireUser(ctx);
    const id = await ctx.db.insert("resumes", {
      userId,
      title: removed.title,
      target: removed.target,
      template: removed.template,
      paper: removed.paper,
      maxPages: removed.maxPages,
      sections: cleanSections(removed.sections),
      hideContact: cleanHideContact(removed.hideContact),
      letterTemplate: removed.letterTemplate,
      ...(removed.size && { size: cleanSize(removed.size) }),
      autoFit: removed.autoFit,
      letter: cleanLetter(removed.letter),
      jobSummary: removed.jobSummary,
      companyResearch: removed.companyResearch,
      updatedAt: Date.now(),
    });
    for (const p of removed.picks) {
      const item = await ctx.db.get("items", p.itemId);
      if (!item || item.userId !== userId) continue;
      const still = async (ids?: Id<"bullets">[]) =>
        ids && (await Promise.all(ids.map((b) => ctx.db.get("bullets", b)))).flatMap((b) => (b && b.itemId === p.itemId ? [b._id] : []));
      const yours = await still(p.yours);
      await ctx.db.insert("picks", {
        userId,
        resumeId: id,
        itemId: p.itemId,
        by: p.by,
        reason: p.reason,
        bullets: await still(p.bullets),
        ...(yours?.length && { yours }),
      });
    }
    if (removed.wasDefault) {
      const profile = await getProfile(ctx, userId);
      if (profile) await ctx.db.patch("profiles", profile._id, { defaultResumeId: id });
    }
    return id;
  },
});

/** The resume new hand-picked resumes start from, or null for none. */
export const setDefault = mutation({
  args: { id: v.union(v.id("resumes"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    if (id) await getOwned(ctx, userId, "resumes", id);
    const profile = await getProfile(ctx, userId);
    if (!profile) throw new ConvexError("Add your details first.");
    await ctx.db.patch("profiles", profile._id, { defaultResumeId: id ?? undefined });
    return null;
  },
});
