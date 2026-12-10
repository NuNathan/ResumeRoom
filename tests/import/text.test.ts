import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { linesFromText, parseResume } from "@/lib/import/parse";
import type { Item } from "@/lib/types";

/*
 * Whole resumes as text, the way people paste them or save them from other tools. Each
 * fixture's file is in ./fixtures; the expectations are what a person would type in by hand.
 */

const read = (name: string) => parseResume(linesFromText(readFileSync(`${__dirname}/fixtures/${name}`, "utf8")));

/** Items without ids and timestamps, with lines as plain text. */
const plain = (items: Item[]) =>
  items.map((i) => {
    const rest: Partial<Item> = { ...i };
    delete rest.id;
    delete rest.createdAt;
    delete rest.tags;
    return "bullets" in i ? { ...rest, bullets: i.bullets.map((b) => b.text) } : rest;
  });

describe("a plain-text resume (ATS style)", () => {
  const { items, contact } = read("ats-plain.txt");

  test("contact details", () => {
    expect(contact).toEqual({ name: "Jane Doe", headline: "Product Designer", email: "jane.doe@example.com", phone: "555-123-4567", location: "Austin, TX" });
  });

  test("every item, as a person would enter it", () => {
    expect(plain(items)).toEqual([
      { kind: "summary", label: "Imported summary", text: "Product designer with six years of experience turning messy workflows into simple tools. Comfortable from research through to shipped pixels." },
      {
        kind: "experience",
        role: "Senior Product Designer",
        org: "Acme Corp",
        location: "Austin, TX",
        start: "2021-01",
        end: null,
        bullets: [
          "Led the redesign of the billing dashboard, cutting support tickets by 30%",
          "Ran research sessions with 40 customers and turned the findings into a roadmap the whole team used",
          "Mentored two junior designers",
        ],
      },
      {
        kind: "experience",
        role: "Product Designer",
        org: "Globex Inc.",
        location: undefined,
        start: "2018-06",
        end: "2020-12",
        bullets: ["Shipped the first mobile app, rated 4.8 in the App Store", "Built the design system used across three products"],
      },
      { kind: "education", degree: "Bachelor of Fine Arts", major: "Design", school: "University of Texas at Austin", location: undefined, start: undefined, end: "2018", bullets: [] },
      ...["Figma", "Sketch", "Prototyping", "User Research", "Usability Testing"].map((name) => ({ kind: "skill", name, group: "Skills" })),
      ...["English", "Spanish"].map((name) => ({ kind: "skill", name, group: "Languages" })),
      { kind: "certification", name: "Google UX Design Certificate", issuer: "", date: "2020", url: undefined },
      { kind: "certification", name: "Certified Usability Analyst", issuer: "Human Factors International", date: "2019", url: undefined },
      { kind: "link", label: "LinkedIn", url: "https://linkedin.com/in/janedoe" },
      { kind: "link", label: "Website", url: "https://janedoe.design" },
    ]);
  });
});

describe("a LinkedIn profile, pasted", () => {
  const { items, contact } = read("linkedin-paste.txt");

  test("contact details", () => {
    expect(contact).toEqual({ name: "Sam Okafor", headline: "Backend Engineer at Stripe", location: "Dublin, Ireland" });
  });

  test("jobs one field per line, durations dropped, descriptions kept", () => {
    expect(plain(items.filter((i) => i.kind === "experience"))).toEqual([
      {
        kind: "experience",
        role: "Software Engineer",
        org: "Stripe",
        location: "Dublin, Ireland",
        start: "2020-01",
        end: null,
        bullets: ["Built the retry scheduler for card payments.", "Led the migration of ledger writes to a new storage engine."],
      },
      {
        kind: "experience",
        role: "Junior Developer",
        org: "Intercom",
        location: "Dublin, Ireland",
        start: "2017-09",
        end: "2019-12",
        bullets: ["Worked on the messenger API."],
      },
    ]);
  });

  test("the About section is the summary; skills split on middots", () => {
    expect(items.find((i) => i.kind === "summary")).toMatchObject({ text: expect.stringMatching(/^I build reliable payment systems/) });
    expect(items.filter((i) => i.kind === "skill").map((i) => "name" in i && i.name)).toEqual(["Go", "Kotlin", "PostgreSQL", "Kafka", "Kubernetes"]);
    expect(items.find((i) => i.kind === "education")).toMatchObject({ degree: "BA (Mod)", major: "Computer Science", school: "Trinity College Dublin", start: "2013", end: "2017" });
  });
});

describe("a compact resume with one line per entry", () => {
  const { items, contact } = read("one-line-entries.txt");

  test("the name shares its line with contact details", () => {
    expect(contact).toEqual({ name: "Alex Kim", email: "alex@kim.dev", phone: "(415) 555-0199" });
  });

  test("entries", () => {
    const summary = plain(items).map((i) => {
      switch (i.kind) {
        case "experience":
          return `job: ${i.role} @ ${i.org} [${i.start}–${i.end}] ${i.location ?? ""}`.trim();
        case "project":
          return `project: ${i.name} — ${i.subtitle} ${i.url ?? ""} ${i.start ?? ""}`.trim();
        case "education":
          return `school: ${i.degree} | ${i.major} @ ${i.school} ${i.end}`;
        case "achievement":
          return `award: ${i.title} ${i.date}`;
        case "skill":
          return `skill: ${i.group}/${i.name}`;
        case "link":
          return `link: ${i.url}`;
        default:
          return i.kind;
      }
    });
    expect(summary).toEqual([
      "job: Data Analyst @ Lyft [2021–2023] San Francisco, CA",
      "job: Research Assistant @ Stanford University [2019-09–2021-06]",
      "project: Citibike Forecast — LSTM model predicting dock availability https://github.com/alexkim/citibike",
      "project: Budget Buddy — personal finance tracker in React Native  2020",
      "school: M.S. | Statistics @ Stanford University 2021",
      "school: B.A. | Economics @ UC Berkeley 2019",
      "skill: Languages/Python",
      "skill: Languages/R",
      "skill: Languages/SQL",
      "skill: Tools/Tableau",
      "skill: Tools/dbt",
      "skill: Tools/Airflow",
      "skill: Tools/Git",
      "award: Dean's List 2019",
      "award: Kaggle Competition Silver Medal 2020",
      "link: https://github.com/alexkim",
    ]);
  });
});

describe("remote, hybrid and on-site", () => {
  const jobs = (text: string) => parseResume(linesFromText(text)).items.filter((i) => i.kind === "experience");

  test("on a line of its own, in any case, it's the location, not a line of the job", () => {
    const [job] = jobs(`Pat Lee
pat@example.com

EXPERIENCE
Software Engineer, Acme
Jan 2021 – Present
remote
• Built the billing API
• Cut deploy time in half`);
    expect(job).toMatchObject({ role: "Software Engineer", org: "Acme", location: "Remote" });
    expect(plain([job])[0]).toMatchObject({ bullets: ["Built the billing API", "Cut deploy time in half"] });
  });

  test("after a city, it goes at the end of the location", () => {
    const [job] = jobs(`Pat Lee
pat@example.com

EXPERIENCE
Data Analyst | Globex | Toronto, ON | hybrid | 2018 – 2020
• Made dashboards`);
    expect(job).toMatchObject({ org: "Globex", location: "Toronto, ON · Hybrid" });
    expect(plain([job])[0]).toMatchObject({ bullets: ["Made dashboards"] });
  });

  test("written after the company", () => {
    const [job] = jobs(`Pat Lee
pat@example.com

EXPERIENCE
Engineer, Initech - remote
2016 – 2018
• Kept the lights on`);
    expect(job).toMatchObject({ role: "Engineer", org: "Initech", location: "Remote" });
  });
});
