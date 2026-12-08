import type { Item, ItemKind } from "./types";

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

/** Order of sections on the printed resume (links and summary sit in the header). */
export const RESUME_ORDER: ItemKind[] = [
  "experience",
  "project",
  "skill",
  "education",
  "certification",
  "achievement",
  "volunteering",
];

/** The line a person recognises an item by. */
export function itemTitle(item: Item): string {
  switch (item.kind) {
    case "experience":
    case "volunteering":
      return `${item.role}, ${item.org}`;
    case "project":
      return item.name;
    case "education":
      return `${item.degree}, ${item.school}`;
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
