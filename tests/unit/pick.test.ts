import { describe, expect, test } from "vitest";
import { baselinePicks, copyPicks, estimateLines, pickForJob, trimOnce, withYourLines } from "@/lib/pick";
import { sampleItems } from "@/lib/seed";
import type { Pick } from "@/lib/types";
import { education, experience, link, project, skill, summary } from "../helpers/items";

const POSTING = `Senior Frontend Engineer. You'll build accessible React components in TypeScript,
own performance of our Next.js app, and work with design on our design system. GraphQL a plus.`;

describe("pickForJob (the stand-in for AI)", () => {
  const items = sampleItems();
  const result = pickForJob(items, POSTING, "Senior Frontend Engineer");

  test("marks every pick as AI's, with a reason", () => {
    const picks = Object.values(result.picks);
    expect(picks.length).toBeGreaterThan(5);
    for (const p of picks) expect(p.by).toBe("ai");
  });

  test("picks skills the post names, and says which it matched", () => {
    const named = items.filter((i) => i.kind === "skill" && ["React", "TypeScript", "GraphQL"].includes(i.name));
    expect(named.length).toBe(3);
    for (const s of named) expect(result.picks[s.id]).toMatchObject({ reason: "Named in the job post" });
    expect(result.matched).toEqual(expect.arrayContaining(["React", "TypeScript"]));
  });

  test("fits on one page by its own estimate", () => {
    expect(estimateLines(items, result.picks)).toBeLessThanOrEqual(51);
  });

  test("puts the most recent job first and keeps line choices within the item", () => {
    const jobs = items.filter((i) => i.kind === "experience");
    const current = jobs.find((j) => j.end === null)!;
    expect(result.picks[current.id]).toBeDefined();
    const lines = new Set(current.bullets.map((b) => b.id));
    for (const b of result.picks[current.id].bullets ?? []) expect(lines.has(b)).toBe(true);
  });

  test("with no job post, still picks recent work", () => {
    const r = pickForJob(items, "", "");
    expect(Object.keys(r.picks).length).toBeGreaterThan(3);
    expect(r.matched).toEqual([]);
  });

  test("an empty library picks nothing", () => {
    expect(pickForJob([], POSTING, "").picks).toEqual({});
  });
});

describe("withYourLines", () => {
  const order = ["a", "b", "c", "d"];
  test("without lines of yours, it's just the new AI pick, or nothing", () => {
    expect(withYourLines({ by: "ai" }, { bullets: ["a"], reason: "R" }, order)).toEqual({ by: "ai", bullets: ["a"], reason: "R" });
    expect(withYourLines({ by: "ai", bullets: ["a"] }, undefined, order)).toBeUndefined();
    expect(withYourLines(undefined, undefined, order)).toBeUndefined();
  });

  test("picked again, it keeps your lines alongside the new ones, in the item's order", () => {
    expect(withYourLines({ by: "ai", yours: ["c"] }, { bullets: ["d", "a"], reason: "R" }, order)).toEqual({
      by: "ai",
      bullets: ["a", "c", "d"],
      yours: ["c"],
      reason: "R",
    });
    // Every line between them is stored as "every line".
    expect(withYourLines({ by: "ai", yours: ["b", "c"] }, { bullets: ["a", "d"] }, order)).toMatchObject({ bullets: undefined, yours: ["b", "c"] });
  });

  test("left out, the item stays with just your lines, as yours", () => {
    expect(withYourLines({ by: "ai", yours: ["d", "b"] }, undefined, order)).toEqual({ by: "you", bullets: ["b", "d"] });
  });

  test("lines that no longer exist don't count", () => {
    expect(withYourLines({ by: "ai", yours: ["gone"] }, undefined, order)).toBeUndefined();
  });
});

describe("trimOnce", () => {
  test("never removes or changes your own picks", () => {
    const items = [experience({ lines: ["a", "b", "c", "d", "e"] }), project(), project()];
    const yours: Record<string, Pick> = Object.fromEntries(items.map((i) => [i.id, { by: "you" as const }]));
    expect(trimOnce(items, yours, "", "")).toBeNull();
  });

  test("leaves lines you added under an AI pick", () => {
    const job = experience({ lines: ["a", "b", "c", "d"] });
    const [a, b, c, d] = job.bullets.map((x) => x.id);
    let picks: Record<string, Pick> = { [job.id]: { by: "ai", bullets: [a, b, c, d], yours: [c, d] } };
    for (let next = trimOnce([job], picks, "", ""); next; next = trimOnce([job], picks, "", "")) picks = next;
    // It trims the AI's own lines only; then, to drop the item, it leaves yours as yours.
    expect(picks[job.id].bullets).toEqual(expect.arrayContaining([c, d]));
  });

  test("first shortens the longest AI-picked job, keeping its order", () => {
    const job = experience({ lines: ["a", "b", "c", "d"] });
    const next = trimOnce([job], { [job.id]: { by: "ai" } }, "", "")!;
    const kept = next[job.id].bullets!;
    expect(kept).toHaveLength(3);
    expect(kept).toEqual(job.bullets.map((b) => b.id).filter((id) => kept.includes(id)));
  });

  test("keeps trimming until there's nothing left to take", () => {
    const items = [experience({ lines: ["a", "b", "c"] }), experience({ lines: ["d", "e"], start: "2010-01", end: "2012-01" })];
    let picks: Record<string, Pick> | null = Object.fromEntries(items.map((i) => [i.id, { by: "ai" as const }]));
    let steps = 0;
    while (picks && steps < 50) {
      const next: Record<string, Pick> | null = trimOnce(items, picks, "", "");
      if (!next) break;
      picks = next;
      steps++;
    }
    expect(steps).toBeGreaterThan(0);
    expect(steps).toBeLessThan(50);
  });
});

describe("estimateLines", () => {
  test("grows with picks and ignores unpicked items and links", () => {
    const job = experience({ lines: ["x".repeat(250)] });
    const l = link("GitHub", "https://github.com");
    const empty = estimateLines([job, l], {});
    const withLink = estimateLines([job, l], { [l.id]: { by: "you" } });
    const withJob = estimateLines([job, l], { [job.id]: { by: "you" } });
    expect(withLink).toBe(empty);
    expect(withJob).toBeGreaterThan(empty + 3); // a heading, a title and three wrapped lines
  });
});

describe("baselinePicks", () => {
  test("a summary, three recent non-intern jobs, two projects, core skills, education and links, all yours", () => {
    const jobs = [
      experience({ role: "A", start: "2022-01", end: null, lines: ["1", "2", "3", "4", "5"] }),
      experience({ role: "B", start: "2020-01", end: "2022-01" }),
      experience({ role: "Intern", start: "2019-06", end: "2019-09" }),
      experience({ role: "C", start: "2018-01", end: "2020-01" }),
      experience({ role: "D", start: "2015-01", end: "2018-01" }),
    ];
    const items = [summary("x"), ...jobs, project(), project(), project(), skill("Go"), skill("Figma", "Tools"), education(), link("GitHub", "https://g")];
    const picks = baselinePicks(items);
    const picked = items.filter((i) => picks[i.id]);
    expect(picked.filter((i) => i.kind === "experience").map((i) => "role" in i && i.role)).toEqual(["A", "B", "C"]);
    expect(picks[jobs[0].id].bullets).toHaveLength(3);
    expect(picked.filter((i) => i.kind === "project")).toHaveLength(2);
    expect(picked.filter((i) => i.kind === "skill").map((i) => "name" in i && i.name)).toEqual(["Go"]);
    expect(Object.values(picks).every((p) => p.by === "you")).toBe(true);
  });
});

test("copyPicks makes them yours and drops items that are gone", () => {
  const job = experience();
  const from: Record<string, Pick> = { [job.id]: { by: "ai", bullets: [job.bullets[0].id], reason: "x" }, gone: { by: "you" } };
  expect(copyPicks([job], from)).toEqual({ [job.id]: { by: "you", bullets: [job.bullets[0].id] } });
});
