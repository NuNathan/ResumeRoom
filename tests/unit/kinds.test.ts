import { describe, expect, test } from "vitest";
import {
  KINDS,
  LIBRARY_ORDER,
  SECTION_ORDER,
  hasBullets,
  isSectionKind,
  itemText,
  itemTitle,
  mergeOrder,
  move,
  sectionOrder,
} from "@/lib/kinds";
import type { ItemKind, SectionKind } from "@/lib/types";
import { achievement, certification, education, experience, link, project, skill, summary, volunteering } from "../helpers/items";

test("every kind has a label and appears in the library", () => {
  const kinds = Object.keys(KINDS) as ItemKind[];
  expect([...LIBRARY_ORDER].sort()).toEqual([...kinds].sort());
  for (const k of kinds) expect(KINDS[k].label).not.toBe("");
});

test("the resume shows every kind except summaries and links, which go in the header", () => {
  expect(SECTION_ORDER).not.toContain("summary");
  expect(SECTION_ORDER).not.toContain("link");
  expect(SECTION_ORDER).toHaveLength(LIBRARY_ORDER.length - 2);
  expect(isSectionKind("skill")).toBe(true);
  expect(isSectionKind("summary")).toBe(false);
});

test("the default order is skills, education, experience, projects, then the rest", () => {
  expect(SECTION_ORDER.slice(0, 4)).toEqual(["skill", "education", "experience", "project"]);
});

describe("sectionOrder", () => {
  test("no saved order is the default order", () => {
    expect(sectionOrder({})).toEqual(SECTION_ORDER);
    expect(sectionOrder({ sections: [] })).toEqual(SECTION_ORDER);
  });

  test("keeps a saved order, and adds anything it leaves out in the default order", () => {
    expect(sectionOrder({ sections: ["project", "skill"] })).toEqual([
      "project",
      "skill",
      "education",
      "experience",
      "certification",
      "achievement",
      "volunteering",
    ]);
  });

  test("drops repeats and kinds that aren't sections", () => {
    const messy = ["experience", "experience", "summary", "link", "nonsense"] as unknown as SectionKind[];
    const order = sectionOrder({ sections: messy });
    expect(order[0]).toBe("experience");
    expect([...order].sort()).toEqual([...SECTION_ORDER].sort());
  });
});

describe("mergeOrder", () => {
  const order: SectionKind[] = ["skill", "education", "experience", "project", "certification", "achievement", "volunteering"];

  test("with every section on screen, the new order is the order on screen", () => {
    const shown = move(order, 0, 3);
    expect(mergeOrder(order, shown)).toEqual(shown);
  });

  test("hidden sections stay just after the section they followed", () => {
    // Education, certifications and volunteering are hidden; move projects to the top.
    // Certifications followed projects, so they go with them.
    const shown: SectionKind[] = ["project", "skill", "experience", "achievement"];
    expect(mergeOrder(order, shown)).toEqual([
      "project",
      "certification",
      "skill",
      "education",
      "experience",
      "achievement",
      "volunteering",
    ]);
  });

  test("a hidden section at the very top stays at the top", () => {
    const shown: SectionKind[] = ["project", "experience"];
    const merged = mergeOrder(["volunteering", "experience", "project"], shown);
    expect(merged).toEqual(["volunteering", "project", "experience"]);
  });
});

describe("move", () => {
  test("moves one item and leaves the original alone", () => {
    const list = ["a", "b", "c", "d"];
    expect(move(list, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(move(list, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(list).toEqual(["a", "b", "c", "d"]);
  });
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
