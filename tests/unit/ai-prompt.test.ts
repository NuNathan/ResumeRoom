import { describe, expect, test } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { RUN_TIMEOUT, TIMED_OUT, chooseCompany, jobSource, jobUrl, needsCompany, needsJob, planFor, sameCompany, settledRun, writesLetter } from "@/convex/aiPlan";
import {
  LetterOutput,
  PicksOutput,
  aliases,
  finalJson,
  jobText,
  liveLetter,
  liveCompact,
  livePicks,
  partialJson,
  streamedField,
  libraryText,
  letterPrompt,
  pickPrompt,
  promptText,
  resolvePicks,
  resumeText,
  toCompanyResearch,
  toJobSummary,
  type JobOutput,
  type LibraryItem,
} from "@/convex/aiPrompt";
import type { CompanyResearch, JobSummary } from "@/convex/validators";
import { letterFit, linesOf, resumeFit } from "@/convex/aiFit";

const noJob = { role: "Engineer", company: "Acme", posting: "" };

/*
 * Deciding what each AI run does, what the agents are shown, and how their answers map
 * back. No model is called here: these check the parts that must hold whatever they answer.
 */

const iid = (s: string) => s as Id<"items">;
const bid = (s: string) => s as Id<"bullets">;

const job: LibraryItem = {
  id: iid("job"),
  kind: "experience",
  tags: ["frontend"],
  role: "Senior Engineer",
  org: "Fieldnote",
  location: "Remote",
  start: "2021-03",
  end: null,
  bullets: [
    { id: bid("b1"), text: "Led the design system" },
    { id: bid("b2"), text: "Cut load time by 40%" },
    { id: bid("b3"), text: "Mentored three engineers" },
  ],
};
const other: LibraryItem = { ...job, id: iid("old"), role: "Web Developer", org: "Cascade", start: "2015-01", end: "2018-01", bullets: [{ id: bid("b9"), text: "Built storefront" }] };
const go: LibraryItem = { id: iid("go"), kind: "skill", tags: [], name: "Go", group: "Languages" };
const intro: LibraryItem = { id: iid("s1"), kind: "summary", tags: [], label: "Frontend", text: "I build fast UI." };
const intro2: LibraryItem = { id: iid("s2"), kind: "summary", tags: [], label: "Backend", text: "I build APIs." };
const library = [job, other, go, intro, intro2];

const target = (over: Partial<{ role: string; company: string; posting: string; url: string }> = {}) => ({
  role: "",
  company: "",
  posting: "",
  ...over,
});

describe("company names", () => {
  test.each([
    ["Acme", "ACME Corp.", true],
    ["Acme Inc", "acme, inc.", true],
    ["OpenAI", "Open AI", true],
    ["IBM", "International Business Machines", true],
    ["Google", "Google DeepMind", true],
    ["Stripe", "Stripe Payments Europe Ltd", true],
    ["Café Nero", "Cafe Nero Group", true],
    ["The Browser Company", "Browser Company of New York", true],
    ["Acme", "Globex", false],
    ["Acme Rockets", "Acme Foods", false],
    ["Meta", "Metabase", false],
    ["", "Acme", false],
  ])("%j and %j: same is %j", (a, b, same) => {
    expect(sameCompany(a, b)).toBe(same);
    expect(sameCompany(b, a)).toBe(same);
  });

  test("a company you typed stays unless the post names a clearly different one", () => {
    expect(chooseCompany("Acme", "Acme Corporation")).toEqual({ company: "Acme" });
    expect(chooseCompany("Acme", "Globex")).toEqual({ company: "Globex", changedFrom: "Acme" });
    expect(chooseCompany("", "Globex")).toEqual({ company: "Globex" });
    expect(chooseCompany("Acme", "")).toEqual({ company: "Acme" });
  });
});

describe("job post links", () => {
  test.each([
    ["https://jobs.acme.com/1", "https://jobs.acme.com/1"],
    ["  acme.com/careers/42 ", "https://acme.com/careers/42"],
    ["http://acme.com", "http://acme.com/"],
    ["", undefined],
    [undefined, undefined],
    ["not a link", null],
    ["localhost:3000", null],
    ["ftp://acme.com/file", null],
    ["javascript:alert(1)", null],
  ])("%j", (raw, expected) => {
    expect(jobUrl(raw)).toBe(expected);
  });
});

describe("what a run does", () => {
  const read = (over: Partial<JobSummary> = {}): JobSummary => ({
    source: "https://acme.com/jobs/1",
    summary: "Build rockets.",
    responsibilities: [],
    requirements: [],
    niceToHave: [],
    keywords: [],
    at: 1,
    ...over,
  });
  const researched = (name: string): CompanyResearch => ({ name, summary: "", values: [], notes: [], sources: [], at: 1 });

  test("the pasted post is read in preference to the link, and pasting it later reads it again", () => {
    const withLink = target({ url: "acme.com/jobs/1" });
    expect(jobSource(withLink)).toBe("https://acme.com/jobs/1");
    const pasted = jobSource({ ...withLink, posting: "We build rockets." })!;
    expect(pasted).toMatch(/^text:/);
    expect(pasted).not.toBe(jobSource({ ...withLink, posting: "We build boats." }));
    expect(needsJob(withLink, { jobSummary: read() })).toBe(false);
    expect(needsJob({ ...withLink, posting: "We build rockets." }, { jobSummary: read() })).toBe(true);
    expect(needsJob(target(), {})).toBe(false);
  });

  test("a link that couldn't be read is tried again next time", () => {
    const withLink = target({ url: "acme.com/jobs/1" });
    expect(needsJob(withLink, { jobSummary: read({ summary: "", note: "Couldn't read the job post at that link" }) })).toBe(true);
  });

  test("a run still going past the time limit has died, and shows as failed", () => {
    const run = { id: "r", status: "running" as const, startedAt: 1_000 };
    expect(settledRun(run, 1_000 + RUN_TIMEOUT)).toBe(run);
    expect(settledRun(run, 1_001 + RUN_TIMEOUT)).toEqual({ ...run, status: "error", error: TIMED_OUT });
    const done = { ...run, status: "done" as const };
    expect(settledRun(done, 1_001 + RUN_TIMEOUT)).toBe(done);
  });

  test("the company is researched once per company", () => {
    expect(needsCompany(target({ company: "Acme" }), {})).toBe(true);
    expect(needsCompany(target({ company: "Acme" }), { companyResearch: researched("ACME Corp") })).toBe(false);
    expect(needsCompany(target({ company: "Globex" }), { companyResearch: researched("Acme") })).toBe(true);
    // No company yet: the post will name it, if there's a post to read.
    expect(needsCompany(target({ url: "acme.com/jobs/1" }), {})).toBe(true);
    expect(needsCompany(target(), {})).toBe(false);
  });

  test("plans", () => {
    const fresh = target({ url: "acme.com/jobs/1", company: "Acme" });
    expect(planFor("tailor", fresh, {}, true)).toEqual(["reading", "researching", "choosing"]);
    expect(planFor("letter", fresh, { jobSummary: read(), companyResearch: researched("Acme") }, true)).toEqual(["writing"]);
    expect(planFor("job", fresh, { jobSummary: read(), companyResearch: researched("Acme") }, true)).toEqual([]);
    // Without Gemini, the Claude agents work from what's there.
    expect(planFor("tailor", fresh, {}, false)).toEqual(["choosing"]);
    // Writing the letter alongside the picks.
    expect(planFor("tailor", fresh, {}, true, true)).toEqual(["reading", "researching", "choosing", "writing"]);
    expect(planFor("letter", fresh, {}, false, true)).toEqual(["writing"]);
    expect(writesLetter({ task: "tailor", plan: ["choosing", "writing"] })).toBe(true);
    expect(writesLetter({ task: "tailor", plan: ["choosing"] })).toBe(false);
  });
});

describe("the job post reader's answer", () => {
  const out: JobOutput = {
    found: true,
    role: "Frontend Engineer",
    company: "Acme",
    location: " Remote (US) ",
    summary: " Build the dashboard. ",
    responsibilities: ["Ship UI", " "],
    requirements: ["React"],
    niceToHave: [],
    keywords: ["TypeScript"],
  };

  test("is tidied and stored with what it read", () => {
    expect(toJobSummary(out, "https://acme.com/jobs/1", 5)).toEqual({
      source: "https://acme.com/jobs/1",
      summary: "Build the dashboard.",
      responsibilities: ["Ship UI"],
      requirements: ["React"],
      niceToHave: [],
      keywords: ["TypeScript"],
      location: "Remote (US)",
      at: 5,
    });
  });

  test("goes to Claude with what the applicant typed and pasted", () => {
    const text = jobText(target({ role: "Frontend Engineer", company: "Acme", posting: "Full post" }), toJobSummary(out, "x", 1));
    expect(text).toContain("Job title: Frontend Engineer");
    expect(text).toContain("Summary: Build the dashboard.");
    expect(text).toContain("Requirements:\n- React");
    expect(text).toContain("<job_post>\nFull post\n</job_post>");
  });
});

test("the company researcher's sources: the search tool's first, web links only, no repeats", () => {
  const r = toCompanyResearch(
    {
      summary: "Acme makes rockets.",
      values: ["Safety first"],
      notes: [],
      sources: [
        { title: "Acme", url: "https://acme.com" },
        { title: "Bad", url: "javascript:alert(1)" },
      ],
    },
    " Acme ",
    [{ title: "news.example", url: "https://news.example/acme" }, { title: "acme.com", url: "https://acme.com" }],
    5,
  );
  expect(r).toMatchObject({ name: "Acme", summary: "Acme makes rockets.", at: 5 });
  expect(r.sources.map((s) => s.url)).toEqual(["https://news.example/acme", "https://acme.com"]);
});

describe("the library as Claude reads it", () => {
  test("short ids for items and their lines, with the details that matter", () => {
    const a = aliases(library);
    const text = libraryText(library, a);
    expect(text).toContain("i1 experience: Senior Engineer, Fieldnote, Remote (2021-03 to present) [tags: frontend]");
    expect(text).toContain("    i1.2: Cut load time by 40%");
    expect(text).toContain("i3 skill: Go (Languages)");
    expect(text).toContain('i4 summary "Frontend": I build fast UI.');
    expect(text).not.toContain("job"); // database ids never go out
  });

  test("with the page's measure, each item and line says what room it takes", () => {
    const fit = resumeFit("classic", "letter");
    const long = { ...job, bullets: [{ id: bid("b7"), text: "x".repeat(fit.bulletChars + 5) }] };
    const school: LibraryItem = {
      id: iid("edu"),
      kind: "education",
      tags: [],
      degree: "B.S.",
      school: "State",
      bullets: [{ id: bid("b8"), text: "Dean's list" }],
    };
    const text = libraryText([long, go, intro, school], aliases([long, go, intro, school]), fit);
    expect(text).toContain("[tags: frontend] {title row and location: 2 lines}");
    expect(text).toContain("    i1.1 {2 lines}: xxx");
    expect(text).toContain("i2 skill: Go (Languages) {part of its group's paragraph}");
    expect(text).toContain('i3 summary "Frontend": I build fast UI. {1 line}');
    // Education's lines aren't bullets, so they aren't counted one by one.
    expect(text).toContain("{title row and school: 2 lines; any lines picked share 1 more, not bullets}");
    expect(text).toContain("    i4.1: Dean's list");
  });

  test("education counts the school's line only when there's a school to print", () => {
    const fit = resumeFit("classic", "letter");
    const edu = (over: Partial<LibraryItem & { kind: "education" }>): LibraryItem => ({ id: iid("edu"), kind: "education", tags: [], degree: "B.S.", school: "State", bullets: [], ...over });
    const room = (item: LibraryItem) => libraryText([item], aliases([item]), fit);
    expect(room(edu({ school: "" }))).toContain("i1 education: B.S. {title row and school: 1 line;");
    expect(room(edu({ degree: "", school: "MIT" }))).toContain("i1 education: MIT {title row and school: 1 line;");
    expect(room(edu({}))).toContain("i1 education: B.S., State {title row and school: 2 lines;");
  });

  test("the picker is told the page's room, the costs and the order sections print in", () => {
    const fit = resumeFit("compact", "a4");
    const text = promptText(pickPrompt({ target: noJob, library: "", theirs: [], pages: 2, fit, style: "Compact", order: ["Skills", "Experience"] }));
    expect(text).toContain(`Page limit: 2 pages, ${2 * fit.linesPerPage} lines in all.`);
    expect(text).toContain(`Each page holds ${fit.linesPerPage} lines.`);
    expect(text).toContain("Sections print in this order: Skills, Experience. Within a section, newest first.");
    expect(text).toContain('It\'s already Compact, the style that fits the most: answer style "keep".');
  });

  test("a resume that isn't Compact gets Compact's figures too, to switch if it needs the room", () => {
    const fit = resumeFit("classic", "letter");
    const compact = resumeFit("compact", "letter");
    expect(compact.linesPerPage).toBeGreaterThan(fit.linesPerPage);
    const text = promptText(pickPrompt({ target: noJob, library: "", theirs: [], pages: 1, fit, style: "Classic", compact, order: [] }));
    expect(text).toContain(`Page limit: one page, ${fit.linesPerPage} lines. That's the most it may take: use less when the relevant material is less.`);
    expect(text).toContain("The resume's style is Classic.");
    expect(text).toContain(`In Compact, the page limit is one page, ${compact.linesPerPage} lines. Each page holds ${compact.linesPerPage} lines.`);
  });

  test("the library gives each line's room in Compact too, where it differs", () => {
    const fit = resumeFit("classic", "letter");
    const compact = resumeFit("compact", "letter");
    const long = { ...job, bullets: [{ id: bid("b7"), text: "x".repeat(fit.bulletChars + 5) }, { id: bid("b9"), text: "short" }] };
    const text = libraryText([long], aliases([long]), fit, compact);
    expect(text).toContain("    i1.1 {2 lines; Compact: 1 line}: ");
    expect(text).toContain("    i1.2 {1 line}: short");
  });

  test("the answer's switch to Compact is caught as it's written", () => {
    expect(liveCompact('{"style":"compa')).toBe(false);
    expect(liveCompact('{"style":"compact')).toBe(true);
    expect(liveCompact('{"style":"keep","approach":"')).toBe(false);
    expect(liveCompact("")).toBe(false);
  });

  test("the letter writer is told how many words fit on its page", () => {
    const base = { name: "Pat", target: noJob, resume: "", notes: "" };
    expect(promptText(letterPrompt({ ...base, fit: { words: 400, lines: 27, lineChars: 93 } }))).toContain("about 400 words (27 lines of 93 characters)");
    expect(promptText(letterPrompt({ ...base, fit: { words: 400, lines: 27, lineChars: 93 } }))).toContain("Write 250 to 380 words.");
    expect(promptText(letterPrompt({ ...base, fit: { words: 300, lines: 20, lineChars: 80 } }))).toContain("Write at most 280 words.");
  });

  test("the resume text has only what's picked, and only the picked lines", () => {
    const text = resumeText(library, new Map([[job.id, [bid("b2")]], [go.id, undefined]]));
    expect(text).toContain("Cut load time by 40%");
    expect(text).not.toContain("Led the design system");
    expect(text).toContain("skill: Go");
    expect(text).not.toContain("Cascade");
  });
});

describe("mapping picks back", () => {
  const a = aliases(library);
  const pick = (id: string, lines: string[] | null = null) => ({ id, lines, reason: " Matches the post " });

  test("lines map to bullet ids in the library's order, trimmed reasons", () => {
    const [p] = resolvePicks({ style: "keep", approach: "", picks: [pick("i1", ["i1.3", "i1.1"])] }, a);
    expect(p).toEqual({ itemId: job.id, bullets: [bid("b1"), bid("b3")], reason: "Matches the post" });
  });

  test("null or every line means every line, so lines added later show up too", () => {
    const picks = resolvePicks({ style: "keep", approach: "", picks: [pick("i1"), pick("i2", ["i2.1"])] }, a);
    expect(picks.map((p) => p.bullets)).toEqual([undefined, undefined]);
  });

  test("unknown ids, lines from another item, repeats and a second summary are dropped", () => {
    const picks = resolvePicks(
      { style: "keep", approach: "", picks: [pick("i99"), pick("i1", ["i2.1", "i1.2", "nope"]), pick("i1"), pick("i4"), pick("i5"), pick("i3")] },
      a,
    );
    expect(picks.map((p) => p.itemId)).toEqual([job.id, intro.id, go.id]);
    expect(picks[0].bullets).toEqual([bid("b2")]);
  });
});

describe("reading an answer as it streams in", () => {
  test.each([
    ["", undefined],
    ["{", {}],
    ['{"approach":"Lead wi', { approach: "Lead wi" }],
    ['{"a":"x",', { a: "x" }],
    ['{"a":"x","b', { a: "x" }],
    ['{"a":"x","b":', { a: "x" }],
    ['{"a":[1,2', { a: [1] }],
    ['{"a":tr', {}],
    ['{"a":null,"b":"y', { a: null, b: "y" }],
    ['{"body":"Para one.\\n\\nPara tw', { body: "Para one.\n\nPara tw" }],
    ['{"body":"caf\\u00', { body: "caf" }],
    ['{"body":"a\\', { body: "a" }],
    ['{"body":"say \\"hi', { body: 'say "hi' }],
    ['{"a":"x"}', { a: "x" }],
  ])("%j reads as %j", (text, want) => {
    expect(partialJson(text)).toEqual(want);
  });

  const a = aliases(library);
  const answer = (picks: object[]) =>
    JSON.stringify({ approach: "Lead with the design system.", picks });
  const p1 = { id: "i1", lines: ["i1.2"], reason: "Shows speed work" };
  const p2 = { id: "i3", lines: null, reason: "The post asks for Go" };

  test("picks show once they're finished; the last waits for the next or the end", () => {
    const whole = answer([p1, p2]);
    const cut = whole.slice(0, whole.indexOf('"i3"') + 3);
    expect(livePicks(cut, a).map((p) => p.itemId)).toEqual([job.id]);
    // The second pick is whole here, but nothing says so until the answer ends.
    const upToEnd = whole.slice(0, -2);
    expect(livePicks(upToEnd, a)).toHaveLength(1);
    expect(livePicks(whole, a, true).map((p) => p.itemId)).toEqual([job.id, go.id]);
    expect(livePicks(whole, a, true)[0].bullets).toEqual([bid("b2")]);
  });

  test("nothing to show before the picks start", () => {
    expect(livePicks('{"approach":"Lead', a)).toEqual([]);
    expect(livePicks("", a)).toEqual([]);
  });

  test("a letter shows word by word, from its greeting on", () => {
    expect(liveLetter('{"to":"Acme","gree')).toBeNull();
    expect(liveLetter('{"to":"Acme","greeting":"Dear Acme team,","body":"I build')).toEqual({
      to: "Acme",
      greeting: "Dear Acme team,",
      body: "I build",
      closing: "",
    });
  });

  test("the final answer: one block, or split by a fallback partway", () => {
    const letter = { to: "Acme", greeting: "Dear Acme team,", body: "I build things.", closing: "Sincerely," };
    const json = JSON.stringify(letter);
    expect(finalJson(LetterOutput, [json])).toEqual(letter);
    // Sonnet declined partway; the fallback model carried on from there.
    expect(finalJson(LetterOutput, [json.slice(0, 30), json.slice(30)])).toEqual(letter);
    // Or started over.
    expect(finalJson(LetterOutput, [json.slice(0, 30), json])).toEqual(letter);
    expect(finalJson(LetterOutput, [json.slice(0, 30)])).toBeNull();
    expect(finalJson(PicksOutput, [JSON.stringify({ approach: "x", picks: [{ id: "i1" }] })])).toBeNull();
  });
});

describe("catching a field as the job post reader writes it", () => {
  test.each([
    ['{"found":tr', "found", undefined],
    ['{"found":true', "found", true],
    ['{"found":true,"role":"AI Eng","company":"BD', "company", undefined],
    ['{"found":true,"role":"AI Eng","company":"BDO Canada"', "company", "BDO Canada"],
    ['{"role":"Lead \\"company\\": X","company":"Acme",', "company", "Acme"],
    ['{"company":"A \\"B\\" C",', "company", 'A "B" C'],
    ['{"company": ""}', "company", ""],
    ['{"n":12', "n", undefined],
    ['{"n":12,', "n", 12],
  ])("%s → %s is %j", (text, key, want) => {
    expect(streamedField(text, key)).toEqual(want);
  });
});

describe("how much fits on a page", () => {
  test("Classic on US Letter is about 53 lines of 106 characters; Compact fits more", () => {
    // 106 is where a bullet of real English wraps in the rendered PDF (see tests/import/page-estimate.test.tsx).
    expect(resumeFit("classic", "letter")).toMatchObject({ linesPerPage: 53, bulletChars: 106 });
    const compact = resumeFit("compact", "letter");
    expect(compact.linesPerPage).toBeGreaterThan(53);
    expect(compact.bulletChars).toBeGreaterThan(106);
    // A4 is taller and narrower.
    expect(resumeFit("classic", "a4").linesPerPage).toBeGreaterThan(53);
    expect(resumeFit("classic", "a4").bulletChars).toBeLessThan(106);
  });

  test("a letter's page holds a body of a few hundred words", () => {
    const classic = letterFit("classic", "letter");
    expect(classic.words).toBeGreaterThanOrEqual(380);
    expect(classic.words).toBeLessThan(500);
    expect(letterFit("compact", "letter").words).toBeGreaterThan(classic.words);
  });

  test("lines of text, rounded up", () => {
    expect(linesOf("short", 100)).toBe(1);
    expect(linesOf("x".repeat(101), 100)).toBe(2);
    expect(linesOf("", 100)).toBe(1);
  });
});
