import { describe, expect, test } from "vitest";
import { compose, defaultAddress, resumeAddress } from "@/lib/compose";
import { achievement, certification, education, experience, link, profile, project, resumeOf, skill, summary } from "../helpers/items";

const home = { id: "a1", label: "Home", text: "Portland, OR" };
const work = { id: "a2", label: "", text: "Seattle, WA" };

describe("the header", () => {
  test("has your name, headline, contact details and picked links", () => {
    const gh = link("GitHub", "https://github.com/alex/");
    const items = [gh, link("Unpicked", "https://x.dev")];
    const doc = compose({ profile: profile({ addresses: [home] }), items }, resumeOf([gh]));
    expect(doc.name).toBe("Alex Kim");
    expect(doc.headline).toBe("Engineer");
    expect(doc.contact).toEqual(["alex@example.com", "555-0100", "Portland, OR", "github.com/alex"]);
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

describe("addresses", () => {
  const p = profile({ addresses: [home, work], defaultAddressId: "a2" });
  test("a resume uses its own address, else your default, else none when set to null", () => {
    expect(resumeAddress(p, { addressId: "a1" })).toBe(home);
    expect(resumeAddress(p, { addressId: undefined })).toBe(work);
    expect(resumeAddress(p, { addressId: null })).toBeUndefined();
    expect(resumeAddress(p, { addressId: "deleted" })).toBe(work);
  });
  test("the default is the first one when none is marked", () => {
    expect(defaultAddress(profile({ addresses: [home, work] }))).toBe(home);
    expect(defaultAddress(profile())).toBeUndefined();
  });
});

describe("sections", () => {
  test("only picked items appear, in the resume's section order", () => {
    const items = [skill("Go"), education(), experience(), project(), certification(), achievement(), experience({ role: "Unpicked" })];
    const doc = compose({ profile: profile(), items }, resumeOf(items.slice(0, 6)));
    expect(doc.sections.map((s) => s.key)).toEqual(["experience", "project", "skill", "education", "certification", "achievement"]);
    const exp = doc.sections[0];
    expect(exp.type === "entries" && exp.entries.map((e) => e.primary)).toEqual(["Engineer"]);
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
