import { describe, expect, test } from "vitest";
import { KINDS, LIBRARY_ORDER, RESUME_ORDER, hasBullets, itemText, itemTitle } from "@/lib/kinds";
import type { ItemKind } from "@/lib/types";
import { achievement, certification, education, experience, link, project, skill, summary, volunteering } from "../helpers/items";

test("every kind has a label and appears in the library", () => {
  const kinds = Object.keys(KINDS) as ItemKind[];
  expect([...LIBRARY_ORDER].sort()).toEqual([...kinds].sort());
  for (const k of kinds) expect(KINDS[k].label).not.toBe("");
});

test("the resume shows every kind except summaries and links, which go in the header", () => {
  expect(RESUME_ORDER).not.toContain("summary");
  expect(RESUME_ORDER).not.toContain("link");
  expect(RESUME_ORDER).toHaveLength(LIBRARY_ORDER.length - 2);
});

describe("itemTitle", () => {
  test.each([
    [experience({ role: "Engineer", org: "Acme" }), "Engineer, Acme"],
    [volunteering({ role: "Mentor", org: "Code Club" }), "Mentor, Code Club"],
    [education({ degree: "BA", school: "York" }), "BA, York"],
    [project({ name: "Ledgerline" }), "Ledgerline"],
    [skill("Go"), "Go"],
    [link("GitHub", "https://github.com"), "GitHub"],
    [certification({ name: "CPWA" }), "CPWA"],
    [achievement({ title: "Speaker" }), "Speaker"],
    [summary("text", "Frontend"), "Frontend"],
  ])("%#", (item, title) => expect(itemTitle(item)).toBe(title));
});

describe("itemText", () => {
  test("includes lines, tags and the kind's extra fields, lowercased", () => {
    const job = experience({ role: "Engineer", lines: ["Built a React app"], tags: ["Frontend"] });
    expect(itemText(job)).toContain("built a react app");
    expect(itemText(job)).toContain("frontend");
    expect(itemText(skill("Go", "Languages"))).toBe("go languages");
    expect(itemText(link("Site", "https://x.dev"))).toContain("https://x.dev");
    expect(itemText(achievement({ title: "Award", issuer: "IEEE", detail: "Best paper" }))).toContain("ieee best paper");
  });
});

test("hasBullets", () => {
  expect(hasBullets(experience())).toBe(true);
  expect(hasBullets(project())).toBe(true);
  expect(hasBullets(skill("Go"))).toBe(false);
  expect(hasBullets(summary("x"))).toBe(false);
});
