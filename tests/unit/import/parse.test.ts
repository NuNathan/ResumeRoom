import { describe, expect, test } from "vitest";
import { linesFromText, parseResume, type Line } from "@/lib/import/parse";
import type { Item, ItemKind, ItemOf } from "@/lib/types";

const parse = (text: string) => parseResume(linesFromText(text.replace(/^\n/, "")));
const ofKind = <K extends ItemKind>(items: Item[], k: K) => items.filter((i): i is ItemOf<K> => i.kind === k);
const lines = (i: Item) => ("bullets" in i ? i.bullets.map((b) => b.text) : []);

describe("sections", () => {
  test.each([
    ["EXPERIENCE", "experience"],
    ["Work Experience", "experience"],
    ["Professional Experience:", "experience"],
    ["W O R K   E X P E R I E N C E", "experience"],
    ["Employment History", "experience"],
    ["SELECTED EXPERIENCE", "experience"],
    ["Relevant Work:", "experience"],
    ["Volunteer Experience", "volunteering"],
  ])("%j starts an experience-like section", (heading, kind) => {
    const { items } = parse(`\n${heading}\nEngineer, Acme | 2020 – 2021\n• Did things`);
    expect(items.map((i) => i.kind)).toEqual([kind]);
  });

  test("references and hobbies are skipped", () => {
    const { items } = parse(`
SKILLS
Go, Rust

REFERENCES
Jane Smith, Manager at Acme, jane@acme.com

HOBBIES
Climbing, chess`);
    expect(items.map((i) => (i.kind === "skill" ? i.name : i.kind))).toEqual(["Go", "Rust"]);
  });

  test("a heading word inside a sentence isn't a heading", () => {
    const { items } = parse(`
SUMMARY
I love education and experience design, and want to keep learning.`);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "summary" });
  });

  test("in plain text, a title-case line with a heading word is not a heading", () => {
    const { items } = parse("EXPERIENCE\nExperience Designer, Acme | 2020 – 2021\n• Did things");
    expect(items).toMatchObject([{ kind: "experience", role: "Experience Designer", org: "Acme" }]);
  });

  test("an unknown big heading inside a section isn't imported as an entry", () => {
    const styled: Line[] = [
      { text: "Experience", bold: true, size: 1.3, gapBefore: true },
      { text: "Engineer, Acme | 2020 – 2021", size: 1 },
      { text: "• Did things", size: 1 },
      { text: "Highlights", bold: true, size: 1.3, gapBefore: true },
      { text: "Designer, Globex | 2018 – 2020", size: 1 },
    ];
    const { items } = parseResume(styled);
    expect(items.map((i) => "role" in i && i.role)).toEqual(["Engineer", "Designer"]);
  });

  test("text with no headings at all finds nothing", () => {
    expect(parse("Just some words\nand more words").items).toEqual([]);
  });
});

describe("contact details", () => {
  test("from a classic header", () => {
    const { contact, items } = parse(`
Jane Doe
Product Designer
jane@doe.com | (512) 555-0100 | Austin, TX | linkedin.com/in/jane | github.com/jane

EXPERIENCE`);
    expect(contact).toEqual({ name: "Jane Doe", headline: "Product Designer", email: "jane@doe.com", phone: "(512) 555-0100", location: "Austin, TX" });
    expect(ofKind(items, "link").map((l) => [l.label, l.url])).toEqual([
      ["LinkedIn", "https://linkedin.com/in/jane"],
      ["GitHub", "https://github.com/jane"],
    ]);
  });

  test("a name in capitals is title-cased; the name can share a line with contact details", () => {
    expect(parse("JANE O'NEIL\n\nSKILLS\nGo").contact.name).toBe("Jane O'Neil");
    expect(parse("Alex Kim | alex@kim.dev | 415-555-0199\n\nSKILLS\nGo").contact).toMatchObject({ name: "Alex Kim", email: "alex@kim.dev" });
  });

  test("an email isn't mistaken for a link", () => {
    const { items } = parse("Jo\njo@company.com\n\nSKILLS\nGo");
    expect(ofKind(items, "link")).toEqual([]);
  });

  test("an untitled paragraph under the header becomes a summary", () => {
    const { items } = parse(`
Jo Park
jo@park.dev

Designer with ten years in fintech, focused on making complex money tools feel simple and calm.

SKILLS
Figma`);
    expect(ofKind(items, "summary")[0].text).toMatch(/^Designer with ten years/);
  });
});

describe("experience", () => {
  test("role, company, place and dates on one line, with lines under it", () => {
    const { items } = parse(`
EXPERIENCE
Senior Engineer, Fieldnote | Portland, OR | Mar 2022 – Present
• Led the design system
• Cut load time in half`);
    expect(items[0]).toMatchObject({ role: "Senior Engineer", org: "Fieldnote", location: "Portland, OR", start: "2022-03", end: null });
    expect(lines(items[0])).toEqual(["Led the design system", "Cut load time in half"]);
  });

  test.each([
    ["Data Analyst at Lyft (2021–2023)", "Data Analyst", "Lyft"],
    ["Lyft — Data Analyst | 2021 – 2023", "Data Analyst", "Lyft"],
    ["Acme Inc. | Engineer | 2021 – 2023", "Engineer", "Acme Inc."],
    ["Research Assistant, Stanford University | 2021 – 2023", "Research Assistant", "Stanford University"],
  ])("%j → role %j at %j", (title, role, org) => {
    const { items } = parse(`EXPERIENCE\n${title}\n• x`);
    expect(items[0]).toMatchObject({ role, org });
  });

  test("company on one line, role and dates on the next", () => {
    const { items } = parse(`
EXPERIENCE
Acme Corp — Austin, TX
Senior Product Designer	Jan 2021 – Present
- Led the redesign`);
    expect(items[0]).toMatchObject({ role: "Senior Product Designer", org: "Acme Corp", location: "Austin, TX", start: "2021-01" });
  });

  test("several roles under one company keep the company", () => {
    const { items } = parse(`
EXPERIENCE
Riverside Medical Center
Charge Nurse | May 2019 – Present
• Supervise 12 nurses
Registered Nurse | Jun 2016 – Apr 2019
• Precepted new nurses`);
    expect(items.map((i) => "org" in i && [i.role, i.org])).toEqual([
      ["Charge Nurse", "Riverside Medical Center"],
      ["Registered Nurse", "Riverside Medical Center"],
    ]);
  });

  test("a wrapped line joins the line above it, undoing hyphenation", () => {
    const { items } = parse(`
EXPERIENCE
Engineer, Acme | 2020 – 2021
• Built the scheduling flow used for 1.4M appoint-
ments a year across the
region
• Second line`);
    expect(lines(items[0])).toEqual(["Built the scheduling flow used for 1.4M appointments a year across the region", "Second line"]);
  });

  test("LinkedIn's durations are dropped", () => {
    const { items } = parse(`
Experience
Software Engineer
Stripe
Jan 2020 - Present · 4 yrs 11 mos
Built the retry scheduler.`);
    expect(items[0]).toMatchObject({ role: "Software Engineer", org: "Stripe", start: "2020-01", end: null });
    expect(lines(items[0])).toEqual(["Built the retry scheduler."]);
  });

  test("entries are split by blank lines even without bullets", () => {
    const { items } = parse(`
EXPERIENCE
Engineer, Acme | 2020 – 2021

Designer, Globex | 2018 – 2020`);
    expect(items.map((i) => "role" in i && i.role)).toEqual(["Engineer", "Designer"]);
  });
});

describe("other sections", () => {
  test("education, either way round", () => {
    const { items } = parse(`
EDUCATION
University of Texas at Austin
Bachelor of Fine Arts in Design, 2018
M.S. Statistics, Stanford University, 2021`);
    expect(ofKind(items, "education").map((e) => [e.degree, e.major, e.school, e.end])).toEqual([
      ["Bachelor of Fine Arts", "Design", "University of Texas at Austin", "2018"],
      ["M.S.", "Statistics", "Stanford University", "2021"],
    ]);
  });

  test.each([
    // The major on its own after a comma, the school on the next line with its province written out.
    [
      "Bachelor of Science (First Class Honours), Computer Science\nUniversity of Calgary, Alberta  Sep 2022 – Jun 2026",
      ["Bachelor of Science (First Class Honours)", "Computer Science", "University of Calgary", "Alberta", "2022-09", "2026-06"],
    ],
    [
      "Bachelor of Science (First Class Honours), Computer Science, University of Calgary  2022 – 2026",
      ["Bachelor of Science (First Class Honours)", "Computer Science", "University of Calgary", undefined, "2022", "2026"],
    ],
    ["University of Calgary\nB.S. Computer Science, 2026", ["B.S.", "Computer Science", "University of Calgary", undefined, undefined, "2026"]],
    ["BSc (Hons) Computer Science, University of Calgary, 2026", ["BSc (Hons)", "Computer Science", "University of Calgary", undefined, undefined, "2026"]],
    ["MBA, Wharton School, 2020", ["MBA", undefined, "Wharton School", undefined, undefined, "2020"]],
    // A campus is part of the school's name, not a place to move out.
    ["B.A. in History, University of California, Berkeley, 2019", ["B.A.", "History", "University of California, Berkeley", undefined, undefined, "2019"]],
  ])("the degree, its major and the school: %j", (text, want) => {
    const [e] = ofKind(parse(`EDUCATION\n${text}`).items, "education");
    expect([e.degree, e.major, e.school, e.location, e.start, e.end]).toEqual(want);
    expect(lines(e)).toEqual([]);
  });

  test("the degree's lines stay lines", () => {
    const [e] = ofKind(parse(`EDUCATION\nBachelor of Science in Computer Science, University of Calgary, 2026\nDean's List · Capstone: compilers`).items, "education");
    expect([e.degree, e.major, lines(e)]).toEqual(["Bachelor of Science", "Computer Science", ["Dean's List", "Capstone: compilers"]]);
  });

  test("skills: grouped by label, split on separators but not inside brackets, de-duplicated", () => {
    const { items } = parse(`
SKILLS
Languages: Python, R, SQL
Tools: WMS (Manhattan, SAP EWM) • CI/CD | Git; git
Figma`);
    expect(ofKind(items, "skill").map((s) => `${s.group}:${s.name}`)).toEqual([
      "Languages:Python",
      "Languages:R",
      "Languages:SQL",
      "Tools:WMS (Manhattan, SAP EWM)",
      "Tools:CI/CD",
      "Tools:Git",
      "Skills:Figma",
    ]);
  });

  test("a section called Languages groups its skills as languages", () => {
    const { items } = parse("LANGUAGES\nEnglish, Tamil");
    expect(ofKind(items, "skill").map((s) => s.group)).toEqual(["Languages", "Languages"]);
  });

  test("an inline 'Skills:' line counts as a section", () => {
    const { items } = parse("Jo\nSkills: Go, Rust");
    expect(ofKind(items, "skill").map((s) => s.name)).toEqual(["Go", "Rust"]);
  });

  test("projects: name, what it is, link and date, one per line", () => {
    const { items } = parse(`
PROJECTS
Citibike Forecast – LSTM model predicting dock availability (github.com/alex/citibike)
Budget Buddy: personal finance tracker in React Native, 2020`);
    expect(ofKind(items, "project").map((p) => [p.name, p.subtitle, p.url, p.start])).toEqual([
      ["Citibike Forecast", "LSTM model predicting dock availability", "https://github.com/alex/citibike", undefined],
      ["Budget Buddy", "personal finance tracker in React Native", undefined, "2020"],
    ]);
  });

  test("certifications: name, issuer and date", () => {
    const { items } = parse(`
CERTIFICATIONS
• Certified Emergency Nurse (CEN), BCEN, 2018
• Google UX Design Certificate (2020)
• Certified Usability Analyst - Human Factors International, 2019`);
    expect(ofKind(items, "certification").map((c) => [c.name, c.issuer, c.date])).toEqual([
      ["Certified Emergency Nurse (CEN)", "BCEN", "2018"],
      ["Google UX Design Certificate", "", "2020"],
      ["Certified Usability Analyst", "Human Factors International", "2019"],
    ]);
  });

  test("awards keep a line of detail under them", () => {
    const { items } = parse(`
AWARDS
Speaker, CascadiaJS | Jun 2024
• Talk on API design
Kaggle Silver Medal, 2020`);
    expect(ofKind(items, "achievement").map((a) => [a.title, a.issuer, a.date, a.detail])).toEqual([
      ["Speaker", "CascadiaJS", "2024-06", "Talk on API design"],
      ["Kaggle Silver Medal", undefined, "2020", undefined],
    ]);
  });

  test("the summary label names where it came from", () => {
    const { items } = parseResume(linesFromText("SUMMARY\nA calm, careful engineer who ships."), "Summary from cv");
    expect(items[0]).toMatchObject({ kind: "summary", label: "Summary from cv" });
  });
});

describe("what it produces", () => {
  const { items } = parse(`
Jo Park
jo@park.dev | jopark.dev
EXPERIENCE
Engineer, Acme | 2020 – Present
• One
SKILLS
Go
PROJECTS
Tool – a CLI`);

  test("every item has a unique id, no tags except skills, and valid fields", () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const i of items) {
      if (i.kind !== "skill") expect(i.tags).toEqual([]);
      if ("bullets" in i) for (const b of i.bullets) expect(b.text.length).toBeGreaterThan(1);
    }
    expect(ofKind(items, "skill")[0].tags).toEqual(["go"]);
  });
});
