import { degreeTitle } from "./format";
import type { Item, ItemKind, Resume, SectionKind } from "./types";

type KindMeta = {
  /** Section heading, in the library and on the resume. */
  label: string;
  /** Singular noun for buttons: "Add experience". */
  noun: string;
  empty: string;
};

export const KINDS: Record<ItemKind, KindMeta> = {
  summary: {
    label: "Summaries",
    noun: "summary",
    empty: "Write a few short intros, one per kind of role you go after. Each resume uses one.",
  },
  experience: {
    label: "Experience",
    noun: "job",
    empty: "Add every job, internship and contract, even the short ones.",
  },
  project: {
    label: "Projects",
    noun: "project",
    empty: "Side projects, open source, class projects, hackathons: anything you built.",
  },
  education: {
    label: "Education",
    noun: "education",
    empty: "Degrees, bootcamps and courses you finished.",
  },
  skill: {
    label: "Skills",
    noun: "skill",
    empty: "Languages, tools, methods. List more than you think you need.",
  },
  certification: {
    label: "Certifications",
    noun: "certification",
    empty: "Licenses and certificates, with who issued them.",
  },
  achievement: {
    label: "Awards and publications",
    noun: "award or publication",
    empty: "Awards, talks, papers, press. Small wins count.",
  },
  volunteering: {
    label: "Volunteering",
    noun: "volunteer role",
    empty: "Mentoring, organizing, community work.",
  },
  link: {
    label: "Links",
    noun: "link",
    empty: "Portfolio, GitHub, LinkedIn, personal site.",
  },
};

/** Order of sections in the library. */
export const LIBRARY_ORDER: ItemKind[] = [
  "summary",
  "experience",
  "project",
  "skill",
  "education",
  "certification",
  "achievement",
  "volunteering",
  "link",
];

/** Where sections print on a resume that hasn't been reordered (links and summary sit in the header). */
export const SECTION_ORDER: SectionKind[] = [
  "skill",
  "education",
  "experience",
  "project",
  "certification",
  "achievement",
  "volunteering",
];

export function isSectionKind(kind: string): kind is SectionKind {
  return (SECTION_ORDER as string[]).includes(kind);
}

/**
 * A resume's section order, complete: its saved order (unknown kinds and repeats dropped),
 * then any section it doesn't mention, in the default order.
 */
export function sectionOrder(resume: Pick<Resume, "sections">): SectionKind[] {
  const saved = [...new Set(resume.sections ?? [])].filter(isSectionKind);
  return [...saved, ...SECTION_ORDER.filter((k) => !saved.includes(k))];
}

/**
 * Reorder when only some sections are on screen: `shown` is the new order of the ones on
 * screen. Each hidden section stays just after whichever section it followed before.
 */
export function mergeOrder(order: SectionKind[], shown: SectionKind[]): SectionKind[] {
  const visible = new Set(shown);
  const next = [...shown];
  order.forEach((kind, i) => {
    if (visible.has(kind)) return;
    const before = order.slice(0, i).reverse().find((k) => next.includes(k));
    next.splice(before ? next.indexOf(before) + 1 : 0, 0, kind);
  });
  return next;
}

/** Move one item in a list from one index to another. */
export function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

/** The line a person recognises an item by. */
export function itemTitle(item: Item): string {
  switch (item.kind) {
    case "experience":
    case "volunteering":
      return `${item.role}, ${item.org}`;
    case "project":
      return item.name;
    case "education":
      return `${degreeTitle(item)}, ${item.school}`;
    case "skill":
      return item.name;
    case "link":
      return item.label;
    case "certification":
      return item.name;
    case "achievement":
      return item.title;
    case "summary":
      return item.label;
  }
}

/** Everything searchable or matchable about an item, as one lowercase string. */
export function itemText(item: Item): string {
  const parts: string[] = [itemTitle(item), ...item.tags];
  switch (item.kind) {
    case "experience":
    case "volunteering":
    case "project":
    case "education":
      parts.push(...item.bullets.map((b) => b.text));
      if (item.kind === "project" && item.subtitle) parts.push(item.subtitle);
      break;
    case "skill":
      parts.push(item.group);
      break;
    case "link":
      parts.push(item.url);
      break;
    case "certification":
      parts.push(item.issuer);
      break;
    case "achievement":
      parts.push(item.issuer ?? "", item.detail ?? "");
      break;
    case "summary":
      parts.push(item.text);
      break;
  }
  return parts.join(" ").toLowerCase();
}

export function hasBullets(
  item: Item,
): item is Extract<Item, { bullets: unknown }> {
  return "bullets" in item;
}
