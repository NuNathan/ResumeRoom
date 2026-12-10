import { hasBullets, itemText } from "./kinds";
import type { Item, Pick, PickedBy } from "./types";

/**
 * Stand-in for the AI picker. Scores every item against the job post by keyword overlap,
 * favours recent work, then trims bullets until the estimate fits on one page.
 * Replace `pickForJob` with a call to the real model; keep the return shape.
 */

const STOP = new Set(
  "a about above after again all also an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with you your yours yourself yourselves work working team teams role join looking build building experience years strong ability using use plus including across within help new great company we're you'll you've".split(
    " ",
  ),
);

export type PickResult = {
  picks: Record<string, Pick>;
  matched: string[];
  considered: number;
  matching: number;
};

let names = new Map<string, string>();
const display = (t: string) => names.get(t) ?? t.charAt(0).toUpperCase() + t.slice(1);

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function contains(haystack: string, term: string) {
  return new RegExp(`(^|[^a-z0-9])${escape(term)}([^a-z0-9]|$)`, "i").test(haystack);
}

function vocabulary(items: Item[]): Set<string> {
  const v = new Set<string>();
  for (const i of items) {
    i.tags.forEach((t) => t.length > 1 && v.add(t.toLowerCase()));
    if (i.kind === "skill") v.add(i.name.toLowerCase());
  }
  return v;
}

function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9.+#-]+/)
      .map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
      .filter((w) => w.length > 3 && !STOP.has(w)),
  );
}

function score(text: string, terms: string[], words: Set<string>) {
  const hits = terms.filter((t) => contains(text, t));
  let s = hits.length * 3;
  for (const w of words) if (text.includes(w)) s += 0.4;
  return { score: s, hits };
}

function endKey(i: Item): string {
  if ("end" in i) return i.end === null ? "9999" : (i.end ?? ("start" in i ? (i.start ?? "") : ""));
  return "";
}

/**
 * Line count for one page at 10pt on Letter, calibrated against the Classic template
 * (about 105 characters per line, 53 lines of usable height). Good enough to steer trimming.
 */
export function estimateLines(items: Item[], picks: Record<string, Pick>): number {
  const wrap = (text: string, width = 102) => Math.max(1, Math.ceil(text.length / width));
  let lines = 4; // name and contact
  const sections = new Set<string>();
  const skillGroups = new Map<string, number>();
  for (const i of items) {
    const p = picks[i.id];
    if (!p || i.kind === "link") continue;
    if (i.kind === "summary") {
      lines += wrap(i.text, 108) + 0.8;
      continue;
    }
    if (!sections.has(i.kind)) {
      sections.add(i.kind);
      lines += 2.2; // gap, heading and rule
    }
    if (i.kind === "skill") {
      skillGroups.set(i.group, (skillGroups.get(i.group) ?? 0) + i.name.length + 2);
      continue;
    }
    lines += 1.4; // title row and the gap after the entry
    if ("location" in i && i.location) lines += 1;
    if (i.kind === "project" && i.url) lines += 1;
    if (i.kind === "achievement" && i.detail) lines += 1;
    if (hasBullets(i)) {
      const chosen = p.bullets ? i.bullets.filter((b) => p.bullets!.includes(b.id)) : i.bullets;
      for (const b of chosen) lines += wrap(b.text);
    }
  }
  for (const chars of skillGroups.values()) lines += wrap(" ".repeat(chars + 12));
  return lines;
}

const BUDGET = 51;

export function pickForJob(items: Item[], posting: string, role: string): PickResult {
  names = new Map(items.flatMap((i) => (i.kind === "skill" ? [[i.name.toLowerCase(), i.name] as const] : [])));
  const text = `${role}\n${posting}`.toLowerCase();
  const vocab = vocabulary(items);
  const terms = [...vocab].filter((t) => contains(text, t));
  const words = keywords(text);
  const picks: Record<string, Pick> = {};
  const scored = new Map<string, { score: number; hits: string[] }>();
  for (const i of items) scored.set(i.id, score(itemText(i), terms, words));

  const reason = (id: string, fallback: string) => {
    const hits = scored.get(id)?.hits ?? [];
    return hits.length ? `Matches ${hits.slice(0, 3).map(display).join(", ")}` : fallback;
  };
  const byScore = (a: Item, b: Item) => scored.get(b.id)!.score - scored.get(a.id)!.score;
  const byRecent = (a: Item, b: Item) => endKey(b).localeCompare(endKey(a));
  const of = <K extends Item["kind"]>(k: K) => items.filter((i): i is Extract<Item, { kind: K }> => i.kind === k);

  // Summary: the one that matches best.
  const summary = of("summary").sort(byScore)[0];
  if (summary) picks[summary.id] = { by: "ai", reason: reason(summary.id, "Closest fit for this role") };

  // Experience: most recent roles, best-matching bullets.
  const jobs = of("experience").sort(byRecent);
  const keepInternships = jobs.length < 3;
  jobs
    .filter((j) => keepInternships || !/intern/i.test(j.role))
    .slice(0, 4)
    .forEach((job, idx) => {
      const limit = idx === 0 ? 5 : idx === 1 ? 4 : 2;
      const best = [...job.bullets]
        .map((bl) => ({ bl, s: score(bl.text.toLowerCase(), terms, words).score }))
        .sort((a, z) => z.s - a.s)
        .slice(0, limit)
        .map((x) => x.bl.id);
      picks[job.id] = {
        by: "ai",
        bullets: job.bullets.filter((bl) => best.includes(bl.id)).map((bl) => bl.id),
        reason: reason(job.id, idx === 0 ? "Most recent role" : "Recent role"),
      };
    });

  // Projects: the ones that match; otherwise the two most recent.
  const projects = of("project");
  const matchingProjects = projects.filter((p) => scored.get(p.id)!.hits.length > 0).sort(byScore);
  (matchingProjects.length ? matchingProjects.slice(0, 3) : projects.sort(byRecent).slice(0, 2)).forEach((p) => {
    picks[p.id] = { by: "ai", reason: reason(p.id, "Recent project") };
  });

  // Skills: everything the post names, then fill with your core groups.
  const skills = of("skill");
  const named = skills.filter((s) => contains(text, s.name.toLowerCase()));
  named.forEach((s) => (picks[s.id] = { by: "ai", reason: "Named in the job post" }));
  for (const s of skills) {
    if (Object.keys(picks).filter((k) => skills.some((x) => x.id === k)).length >= 16) break;
    if (!picks[s.id] && (s.group === "Languages" || s.group === "Frameworks") && scored.get(s.id)!.score > 0)
      picks[s.id] = { by: "ai", reason: "Related to the job post" };
  }

  of("education")
    .sort(byRecent)
    .slice(0, 2)
    .forEach((e) => (picks[e.id] = { by: "ai", reason: reason(e.id, "Your education") }));

  for (const k of ["certification", "achievement", "volunteering"] as const) {
    of(k)
      .filter((i) => scored.get(i.id)!.hits.length > 0)
      .sort(byScore)
      .slice(0, 2)
      .forEach((i) => (picks[i.id] = { by: "ai", reason: reason(i.id, "") }));
  }

  of("link")
    .slice(0, 3)
    .forEach((l) => (picks[l.id] = { by: "ai", reason: "Contact link" }));

  // Trim to one page by the estimate. The composer runs `trimOnce` again against the real layout.
  let guard = 60;
  let current = picks;
  while (estimateLines(items, current) > BUDGET && guard-- > 0) {
    const next = trimOnce(items, current, posting, role);
    if (!next) break;
    current = next;
  }
  // `current` is `picks` itself when nothing needed trimming, so return it rather than copy over.
  const pickedIds = Object.keys(current);
  return {
    picks: current,
    matched: terms.map(display),
    considered: items.length,
    matching: pickedIds.filter((pid) => (scored.get(pid)?.hits.length ?? 0) > 0).length,
  };
}

/**
 * Removes the least useful AI pick, or one line from it. Never touches your own picks.
 * Returns null when there is nothing left to trim.
 */
export function trimOnce(
  items: Item[],
  picks: Record<string, Pick>,
  posting: string,
  role: string,
): Record<string, Pick> | null {
  const text = `${role}\n${posting}`.toLowerCase();
  const terms = [...vocabulary(items)].filter((t) => contains(text, t));
  const words = keywords(text);
  const rank = (t: string) => score(t.toLowerCase(), terms, words).score;
  const ai = (k: Item["kind"]) =>
    items
      .filter((i) => i.kind === k && picks[i.id]?.by === "ai")
      .sort((a, b) => rank(itemText(a)) - rank(itemText(b))); // weakest first
  const recentFirst = (list: Item[]) => [...list].sort((a, b) => endKey(b).localeCompare(endKey(a)));
  const next = { ...picks };

  // Lines you added under an AI pick are yours: trimming leaves them.
  const yoursOf = (i: Item) => next[i.id]?.yours ?? [];
  const picked = (i: Item) => {
    if (!hasBullets(i)) return [];
    const p = next[i.id];
    return p.bullets ? i.bullets.filter((b) => p.bullets!.includes(b.id)) : i.bullets;
  };
  /** The AI's own lines on an item, the ones trimming may drop. */
  const bulletsOf = (i: Item) => picked(i).filter((b) => !yoursOf(i).includes(b.id));
  const dropWeakestBullet = (i: Item) => {
    const weakest = [...bulletsOf(i)].sort((a, b) => rank(a.text) - rank(b.text))[0];
    next[i.id] = { ...next[i.id], bullets: picked(i).filter((b) => b !== weakest).map((b) => b.id) };
    return next;
  };
  const remove = (i: Item) => {
    const yours = yoursOf(i);
    // With your lines on it, the item stays with just those, as yours.
    if (yours.length) next[i.id] = { by: "you", bullets: yours };
    else delete next[i.id];
    return next;
  };

  // 1. Long jobs lose their weakest lines, down to two each.
  const longJob = ai("experience")
    .filter((j) => bulletsOf(j).length > 2)
    .sort((a, b) => bulletsOf(b).length - bulletsOf(a).length)[0];
  if (longJob) return dropWeakestBullet(longJob);
  // 2. Education details go.
  const eduWithLines = ai("education").find((e) => bulletsOf(e).length > 0);
  if (eduWithLines) return (next[eduWithLines.id] = { ...next[eduWithLines.id], bullets: yoursOf(eduWithLines) }), next;
  // 3. Volunteering, then extra awards and certifications, then extra projects.
  const vol = ai("volunteering")[0];
  if (vol) return remove(vol);
  for (const k of ["achievement", "certification", "project"] as const) {
    const list = ai(k);
    if (list.length > 1) return remove(list[0]);
  }
  // 4. Projects and older jobs drop to one line.
  const longProject = ai("project").find((p) => bulletsOf(p).length > 1);
  if (longProject) return dropWeakestBullet(longProject);
  const olderJob = recentFirst(ai("experience"))
    .slice(1)
    .reverse()
    .find((j) => bulletsOf(j).length > 1);
  if (olderJob) return dropWeakestBullet(olderJob);
  // 5. Last awards and certifications, then the oldest job.
  for (const k of ["achievement", "certification"] as const) {
    const list = ai(k);
    if (list.length) return remove(list[0]);
  }
  const jobs = recentFirst(ai("experience"));
  if (jobs.length > 2) return remove(jobs[jobs.length - 1]);
  return null;
}

/**
 * Starting picks for a hand-picked resume when you haven't set a default:
 * a summary, your three most recent jobs (first three lines each), two recent projects,
 * core skills, education and links. Everything is marked as your pick.
 */
export function baselinePicks(items: Item[]): Record<string, Pick> {
  const picks: Record<string, Pick> = {};
  const you = (i: Item, bullets?: string[]) => (picks[i.id] = { by: "you", bullets });
  const recent = <K extends Item["kind"]>(k: K) =>
    items
      .filter((i): i is Extract<Item, { kind: K }> => i.kind === k)
      .sort((a, b) => endKey(b).localeCompare(endKey(a)));

  const summary = items.find((i) => i.kind === "summary");
  if (summary) you(summary);
  const jobs = recent("experience");
  const mainJobs = jobs.filter((j) => !/intern/i.test(j.role));
  (mainJobs.length ? mainJobs : jobs).slice(0, 3).forEach((j) =>
    you(j, j.bullets.length > 3 ? j.bullets.slice(0, 3).map((b) => b.id) : undefined),
  );
  recent("project")
    .slice(0, 2)
    .forEach((p) => you(p, p.bullets.length > 2 ? p.bullets.slice(0, 2).map((b) => b.id) : undefined));
  const skills = items.filter((i) => i.kind === "skill");
  const core = skills.filter((s) => s.kind === "skill" && ["Languages", "Frameworks"].includes(s.group));
  (core.length ? core : skills.slice(0, 12)).forEach((s) => you(s));
  recent("education")
    .slice(0, 2)
    .forEach((e) => you(e, []));
  items.filter((i) => i.kind === "link").slice(0, 3).forEach((l) => you(l));
  return picks;
}

/** Copies another resume's picks as your own, skipping items that no longer exist. */
export function copyPicks(items: Item[], from: Record<string, Pick>): Record<string, Pick> {
  const ids = new Set(items.map((i) => i.id));
  return Object.fromEntries(
    Object.entries(from)
      .filter(([id]) => ids.has(id))
      .map(([id, p]) => [id, { by: "you" as const, bullets: p.bullets }]),
  );
}

/**
 * An item's pick after an AI run, keeping the lines you added yourself under its earlier AI
 * pick. `fresh` is the new run's pick for the item, or undefined if it left the item out;
 * `order` is the item's line ids, in order.
 * - Picked again: the new lines and yours, yours still marked as yours.
 * - Left out: just your lines, and the item becomes yours.
 */
export function withYourLines<Id extends string>(
  old: { by: PickedBy; bullets?: Id[]; yours?: Id[]; reason?: string } | undefined,
  fresh: { bullets?: Id[]; reason?: string } | undefined,
  order: Id[],
): { by: PickedBy; bullets?: Id[]; yours?: Id[]; reason?: string } | undefined {
  const yours = old?.by === "ai" ? (old.yours ?? []).filter((b) => order.includes(b)) : [];
  if (!yours.length) return fresh && { by: "ai", bullets: fresh.bullets, ...(fresh.reason !== undefined && { reason: fresh.reason }) };
  const all = (ids: Id[]) => (ids.length === order.length ? undefined : ids);
  if (!fresh) return { by: "you", bullets: all(order.filter((b) => yours.includes(b))) };
  const bullets = fresh.bullets && all(order.filter((b) => fresh.bullets!.includes(b) || yours.includes(b)));
  return { by: "ai", bullets, yours, ...(fresh.reason !== undefined && { reason: fresh.reason }) };
}
