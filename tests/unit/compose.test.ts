import { describe, expect, test } from "vitest";
import { compose } from "@/lib/compose";
import { achievement, certification, education, experience, link, profile, project, resumeOf, skill, summary } from "../helpers/items";

describe("the header", () => {
  test("has your name, contact details and picked links, and no headline", () => {
    const gh = link("GitHub", "https://github.com/alex/");
    const items = [gh, link("Unpicked", "https://x.dev")];
    const doc = compose({ profile: profile(), items }, resumeOf([gh]));
    expect(doc.name).toBe("Alex Kim");
    expect(doc).not.toHaveProperty("headline");
    expect(doc.contact).toEqual(["alex@example.com", "555-0100", "github.com/alex"]);
  });

  test("leaves off the email or phone the resume hides, and keeps its picked links", () => {
    const gh = link("GitHub", "https://github.com/alex/");
    const state = { profile: profile(), items: [gh] };
    expect(compose(state, resumeOf([gh], { hideContact: ["phone"] })).contact).toEqual(["alex@example.com", "github.com/alex"]);
    expect(compose(state, resumeOf([gh], { hideContact: ["email", "phone"] })).contact).toEqual(["github.com/alex"]);
    expect(compose(state, resumeOf([gh], { hideContact: [] })).contact).toEqual(["alex@example.com", "555-0100", "github.com/alex"]);
  });

  test("leaves out empty contact details", () => {
    const doc = compose({ profile: profile({ email: "", phone: "" }), items: [] }, resumeOf([]));
    expect(doc.contact).toEqual([]);
  });

  test("uses the picked summary", () => {
    const s = summary("I build things.");
    const doc = compose({ profile: profile(), items: [summary("Other"), s] }, resumeOf([s]));
    expect(doc.summary).toBe("I build things.");
  });
});

describe("sections", () => {
  const items = [skill("Go"), education(), experience(), project(), certification(), achievement(), experience({ role: "Unpicked" })];
  const picked = items.slice(0, 6);
  const keys = (sections?: Parameters<typeof resumeOf>[1]) =>
    compose({ profile: profile(), items }, resumeOf(picked, sections)).sections.map((s) => s.key);

  test("only picked items appear, skills, education, experience and projects first by default", () => {
    expect(keys()).toEqual(["skill", "education", "experience", "project", "certification", "achievement"]);
    const doc = compose({ profile: profile(), items }, resumeOf(picked));
    const exp = doc.sections.find((s) => s.key === "experience")!;
    expect(exp.type === "entries" && exp.entries.map((e) => e.primary)).toEqual(["Engineer"]);
  });

  test("follow the resume's own order", () => {
    const sections = ["achievement", "project", "experience", "certification", "education", "skill", "volunteering"] as const;
    expect(keys({ sections: [...sections] })).toEqual(["achievement", "project", "experience", "certification", "education", "skill"]);
  });

  test("sections a saved order leaves out still print, after the ones it names", () => {
    expect(keys({ sections: ["project"] })).toEqual(["project", "skill", "education", "experience", "certification", "achievement"]);
  });

  test("entries are newest first, with current roles on top", () => {
    const old = experience({ role: "Old", start: "2015-01", end: "2017-01" });
    const mid = experience({ role: "Mid", start: "2017-01", end: "2020-01" });
    const now = experience({ role: "Now", start: "2020-01", end: null });
    const doc = compose({ profile: profile(), items: [old, now, mid] }, resumeOf([old, now, mid]));
    const s = doc.sections[0];
    expect(s.type === "entries" && s.entries.map((e) => e.primary)).toEqual(["Now", "Mid", "Old"]);
  });

  test("only the picked lines print, in the item's order", () => {
    const job = experience({ lines: ["one", "two", "three"] });
    const [b1, , b3] = job.bullets.map((b) => b.id);
    const doc = compose({ profile: profile(), items: [job] }, resumeOf([job], { picks: { [job.id]: { by: "you", bullets: [b3, b1] } } }));
    const s = doc.sections[0];
    expect(s.type === "entries" && s.entries[0].bullets).toEqual(["one", "three"]);
  });

  test("education has no bullets: the school goes on a line of its own, and its lines share one plain line, without repeating the school", () => {
    const lines = ["State University", "Dean's list", "Coursework: compilers, databases"];
    const edu = education({ bullets: lines.map((text, n) => ({ id: `eb${n}`, text })) });
    const doc = compose({ profile: profile(), items: [edu] }, resumeOf([edu]));
    const s = doc.sections[0];
    expect(s.type === "entries" && s.entries[0]).toMatchObject({
      primary: "B.S. Computer Science",
      under: "State University",
      bullets: [],
      details: "Dean's list · Coursework: compilers, databases",
    });
    expect(s.type === "entries" && s.entries[0].secondary).toBeUndefined();
    const plain = education();
    const bare = compose({ profile: profile(), items: [plain] }, resumeOf([plain]));
    expect(bare.sections[0].type === "entries" && bare.sections[0].entries[0].details).toBeUndefined();
  });

  test("education without a school prints nothing under the degree; one without a degree leads with the school", () => {
    const entry = (over: Parameters<typeof education>[0]) => {
      const edu = education(over);
      const s = compose({ profile: profile(), items: [edu] }, resumeOf([edu])).sections[0];
      return s.type === "entries" ? s.entries[0] : null;
    };
    expect(entry({ school: "" })).toMatchObject({ primary: "B.S. Computer Science", under: undefined });
    expect(entry({ degree: "", school: "MIT" })).toMatchObject({ primary: "MIT", under: undefined });
  });

  test("a major prints after the degree, and a line that only repeats it is left out", () => {
    const edu = education({ degree: "Bachelor of Science", major: "Computer Science", bullets: [{ id: "b1", text: "Computer Science" }, { id: "b2", text: "Dean's list" }] });
    const doc = compose({ profile: profile(), items: [edu] }, resumeOf([edu]));
    const s = doc.sections[0];
    expect(s.type === "entries" && s.entries[0]).toMatchObject({ primary: "Bachelor of Science in Computer Science", details: "Dean's list" });
  });

  test("an entry shows its parts", () => {
    const job = experience({ role: "Engineer", org: "Acme", location: "Remote", start: "2020-01", end: "2022-06" });
    const p = project({ name: "Tool", subtitle: "CLI", url: "https://github.com/a/tool" });
    const a = achievement({ title: "Award", issuer: "IEEE", date: "2021-05", detail: "Best paper" });
    const doc = compose({ profile: profile(), items: [job, p, a] }, resumeOf([job, p, a]));
    const entries = doc.sections.flatMap((s) => (s.type === "entries" ? s.entries : []));
    expect(entries[0]).toMatchObject({ primary: "Engineer", secondary: "Acme", meta: "Remote", date: "Jan 2020 – Jun 2022" });
    expect(entries[1]).toMatchObject({ primary: "Tool", secondary: "CLI", meta: "github.com/a/tool" });
    expect(entries[2]).toMatchObject({ primary: "Award", secondary: "IEEE", date: "May 2021", bullets: ["Best paper"] });
  });

  test("skills are grouped, in the order the groups first appear", () => {
    const items = [skill("Go", "Languages"), skill("React", "Frameworks"), skill("Rust", "Languages")];
    const doc = compose({ profile: profile(), items }, resumeOf(items));
    expect(doc.sections[0]).toEqual({
      type: "skills",
      key: "skill",
      title: "Skills",
      groups: [
        { group: "Languages", names: ["Go", "Rust"] },
        { group: "Frameworks", names: ["React"] },
      ],
    });
  });

  test("nothing picked gives an empty page", () => {
    const doc = compose({ profile: profile(), items: [experience()] }, resumeOf([]));
    expect(doc.sections).toEqual([]);
    expect(doc.summary).toBeUndefined();
  });
});
