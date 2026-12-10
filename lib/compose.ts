import { KINDS, sectionOrder } from "./kinds";
import { educationRows, formatMonth, formatRange, stripProtocol } from "./format";
import type { AppState, Item, Resume } from "./types";

export type Entry = {
  id: string;
  primary: string;
  secondary?: string;
  /** A line of its own under the title row: an education's school. */
  under?: string;
  meta?: string;
  date?: string;
  bullets: string[];
  /** A plain line under the title instead of bullets: an education's coursework or honors. */
  details?: string;
};

export type Section =
  | { type: "entries"; key: string; title: string; entries: Entry[] }
  | { type: "skills"; key: string; title: string; groups: { group: string; names: string[] }[] };

export type Composed = {
  name: string;
  contact: string[];
  summary?: string;
  sections: Section[];
};

function toEntry(item: Item, bulletIds?: string[]): Entry | null {
  const pickBullets = (bs: { id: string; text: string }[]) =>
    (bulletIds ? bs.filter((b) => bulletIds.includes(b.id)) : bs).map((b) => b.text);
  switch (item.kind) {
    case "experience":
    case "volunteering":
      return {
        id: item.id,
        primary: item.role,
        secondary: item.org,
        meta: item.location,
        date: formatRange(item.start, item.end),
        bullets: pickBullets(item.bullets),
      };
    case "project":
      return {
        id: item.id,
        primary: item.name,
        secondary: item.subtitle,
        meta: item.url ? stripProtocol(item.url) : undefined,
        date: formatRange(item.start, item.end),
        bullets: pickBullets(item.bullets),
      };
    case "education": {
      // Not bullets: a school with bullet points under it looks like a job. Its lines go on
      // one plain line, leaving out any that only repeat the school, degree or major.
      const same = (a: string, b: string) => a.trim().toLowerCase().replace(/[.,]$/, "") === b.trim().toLowerCase();
      const lines = pickBullets(item.bullets).filter((t) => t.trim() && !same(t, item.school) && !same(t, item.degree) && !same(t, item.major ?? ""));
      const rows = educationRows(item);
      return {
        id: item.id,
        // The degree and major lead; the school goes on the line under them.
        primary: rows.title,
        under: rows.under,
        meta: item.location,
        date: formatRange(item.start, item.end),
        bullets: [],
        ...(lines.length > 0 && { details: lines.join(" · ") }),
      };
    }
    case "certification":
      return { id: item.id, primary: item.name, secondary: item.issuer, date: formatMonth(item.date), bullets: [] };
    case "achievement":
      return {
        id: item.id,
        primary: item.title,
        secondary: item.issuer,
        date: formatMonth(item.date),
        bullets: item.detail ? [item.detail] : [],
      };
    default:
      return null;
  }
}

/** Sort key for newest first: current roles, then by end or other date. */
export const recency = (e: Item) => {
  if ("end" in e && e.end === null) return "9999";
  if ("end" in e && e.end) return e.end;
  if ("date" in e && e.date) return e.date;
  if ("start" in e && e.start) return e.start;
  return "";
};

/** Email and phone, unless the resume leaves them off, and the links it picks: the contact line under your name. */
export function contactLine(
  state: Pick<AppState, "profile" | "items">,
  resume: Pick<Resume, "picks" | "hideContact">,
): string[] {
  const hide = new Set(resume.hideContact);
  const links = state.items.flatMap((i) => (i.kind === "link" && resume.picks[i.id] ? [stripProtocol(i.url)] : []));
  const own = (["email", "phone"] as const).flatMap((f) => (hide.has(f) ? [] : [state.profile[f].trim()]));
  return [...own, ...links].filter((c) => !!c);
}

export function compose(
  state: Pick<AppState, "profile" | "items">,
  resume: Pick<Resume, "picks" | "sections" | "hideContact">,
): Composed {
  const { profile, items } = state;
  const picked = items.filter((i) => resume.picks[i.id]);

  const contact = contactLine(state, resume);
  const summary = picked.find((i) => i.kind === "summary");

  const sections: Section[] = [];
  for (const kind of sectionOrder(resume)) {
    const ofKind = picked.filter((i) => i.kind === kind);
    if (!ofKind.length) continue;
    if (kind === "skill") {
      const groups = new Map<string, string[]>();
      for (const s of ofKind) {
        if (s.kind !== "skill") continue;
        groups.set(s.group, [...(groups.get(s.group) ?? []), s.name]);
      }
      sections.push({
        type: "skills",
        key: kind,
        title: KINDS[kind].label,
        groups: [...groups].map(([group, names]) => ({ group, names })),
      });
      continue;
    }
    const entries = [...ofKind]
      .sort((a, b) => recency(b).localeCompare(recency(a)))
      .map((i) => toEntry(i, resume.picks[i.id]?.bullets))
      .filter((e): e is Entry => !!e);
    sections.push({ type: "entries", key: kind, title: KINDS[kind].label, entries });
  }

  return {
    name: profile.name,
    contact,
    summary: summary?.kind === "summary" ? summary.text : undefined,
    sections,
  };
}

export const PAPER = {
  letter: { widthPt: 612, heightPt: 792, label: "US Letter" },
  a4: { widthPt: 595.28, heightPt: 841.89, label: "A4" },
} as const;

export const TEMPLATES = {
  classic: { label: "Classic", description: "Serif, centered header" },
  modern: { label: "Modern", description: "Sans serif, left-aligned" },
  compact: { label: "Compact", description: "Smaller type, fits more" },
} as const;
