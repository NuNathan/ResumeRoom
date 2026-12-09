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
export const target = v.object({ role: v.string(), company: v.string(), posting: v.string() });

/** A cover letter for one application. */
export const coverLetter = v.object({ to: v.string(), greeting: v.string(), body: v.string(), closing: v.string() });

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
    reason: v.optional(v.string()),
  }),
);
export type PicksArg = Infer<typeof picksArg>;
