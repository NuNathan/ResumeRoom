import { KINDS, RESUME_ORDER } from "./kinds";
import { formatMonth, formatRange, stripProtocol } from "./format";
import type { Address, AppState, Item, Profile, Resume } from "./types";

export type Entry = {
  id: string;
  primary: string;
  secondary?: string;
  meta?: string;
  date?: string;
  bullets: string[];
};

export type Section =
  | { type: "entries"; key: string; title: string; entries: Entry[] }
  | { type: "skills"; key: string; title: string; groups: { group: string; names: string[] }[] };

export type Composed = {
  name: string;
  headline: string;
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
    case "education":
      return {
        id: item.id,
        primary: item.degree,
        secondary: item.school,
        meta: item.location,
        date: formatRange(item.start, item.end),
        bullets: pickBullets(item.bullets),
      };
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

const recency = (e: Item) => {
  if ("end" in e && e.end === null) return "9999";
  if ("end" in e && e.end) return e.end;
  if ("date" in e && e.date) return e.date;
  if ("start" in e && e.start) return e.start;
  return "";
};

export function defaultAddress(profile: Profile): Address | undefined {
  return profile.addresses.find((a) => a.id === profile.defaultAddressId) ?? profile.addresses[0];
}

/** The address a resume prints: its own choice, your default, or none. */
export function resumeAddress(profile: Profile, resume: Pick<Resume, "addressId">): Address | undefined {
  if (resume.addressId === null) return undefined;
  return profile.addresses.find((a) => a.id === resume.addressId) ?? defaultAddress(profile);
}

export function compose(
  state: Pick<AppState, "profile" | "items">,
  resume: Pick<Resume, "picks" | "addressId">,
): Composed {
  const { profile, items } = state;
  const picked = items.filter((i) => resume.picks[i.id]);

  const links = picked.filter((i) => i.kind === "link").map((l) => stripProtocol(l.url));
  const contact = [profile.email, profile.phone, resumeAddress(profile, resume)?.text, ...links].filter(
    (c): c is string => !!c,
  );
  const summary = picked.find((i) => i.kind === "summary");

  const sections: Section[] = [];
  for (const kind of RESUME_ORDER) {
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
    headline: profile.headline,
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
