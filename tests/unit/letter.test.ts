import { describe, expect, test } from "vitest";
import { PLACEHOLDER, blankLetter, composeLetter, formatLetterDate, starterLetter, wordCount } from "@/lib/letter";
import type { CoverLetter } from "@/lib/types";
import { experience, link, profile, resumeOf, skill } from "../helpers/items";

const DAY = new Date(2026, 11, 9);
const letter = (over: Partial<CoverLetter> = {}): CoverLetter => ({
  to: "Pat Lee\nAcme Inc.",
  greeting: "Dear Pat,",
  body: "First paragraph.\n\nSecond paragraph,\nwith a line break.\n\n\n  Third.  ",
  closing: "Best,",
  ...over,
});

describe("composeLetter", () => {
  test("lays out the header, date, recipient, greeting, paragraphs, closing and signature", () => {
    const gh = link("GitHub", "https://github.com/alex");
    const doc = composeLetter({ profile: profile(), items: [gh] }, resumeOf([gh], { letter: letter() }), DAY);
    expect(doc).toEqual({
      name: "Alex Kim",
      contact: ["alex@example.com", "555-0100", "github.com/alex"],
      date: "December 9, 2026",
      to: ["Pat Lee", "Acme Inc."],
      greeting: "Dear Pat,",
      paragraphs: ["First paragraph.", "Second paragraph,\nwith a line break.", "Third."],
      closing: "Best,",
      signature: "Alex Kim",
    });
  });

  test("the contact line matches the resume's: links only when the resume picks them", () => {
    const gh = link("GitHub", "https://github.com/alex");
    const doc = composeLetter({ profile: profile(), items: [gh] }, resumeOf([], { letter: letter() }), DAY);
    expect(doc.contact).toEqual(["alex@example.com", "555-0100"]);
  });

  test("the letter hides the same contact details as its resume", () => {
    const doc = composeLetter({ profile: profile(), items: [] }, resumeOf([], { letter: letter(), hideContact: ["email"] }), DAY);
    expect(doc.contact).toEqual(["555-0100"]);
  });

  test("blank lines in To are dropped, and no letter composes to an empty page", () => {
    expect(composeLetter({ profile: profile(), items: [] }, resumeOf([], { letter: letter({ to: "\n Acme \n\n" }) }), DAY).to).toEqual(["Acme"]);
    const empty = composeLetter({ profile: profile(), items: [] }, resumeOf([]), DAY);
    expect(empty).toMatchObject({ to: [], greeting: "", paragraphs: [], closing: "", signature: "Alex Kim" });
  });
});

test("dates print in full", () => {
  expect(formatLetterDate(new Date(2027, 0, 3))).toBe("January 3, 2027");
});

test("a blank letter is addressed to the company, with the usual greeting and closing", () => {
  expect(blankLetter({ role: "Designer", company: " Globex ", posting: "" })).toEqual({
    to: "Globex",
    greeting: "Dear Hiring Manager,",
    body: "",
    closing: "Sincerely,",
  });
});

describe("wordCount", () => {
  test.each([
    ["", 0],
    ["   \n\n ", 0],
    ["One two three.", 3],
    ["Line one\n\nline two — with a dash", 7], // the dash isn't a word
    ["I'm applying; it's 2026.", 4],
  ])("%j has %i words", (text, n) => {
    expect(wordCount(text)).toBe(n);
  });
});

test("placeholders are text in square brackets", () => {
  expect(PLACEHOLDER.test("Thanks. [Add a result here.]")).toBe(true);
  expect(PLACEHOLDER.test("Built [x] and [y]")).toBe(false); // too short to be a prompt
  expect(PLACEHOLDER.test("No brackets at all")).toBe(false);
});

describe("starterLetter", () => {
  const old = experience({ role: "Web Developer", org: "Cascade", start: "2015-01", end: "2018-01", lines: ["Built the storefront"] });
  const now = experience({ role: "Senior Engineer", org: "Fieldnote", start: "2020-01", end: null, lines: ["Led the design system", "Cut load time by half"] });
  const go = skill("Go");
  const react = skill("React");
  const sql = skill("SQL");
  const figma = skill("Figma");
  const items = [old, now, go, react, sql, figma];
  const target = { role: "Frontend Engineer", company: "Acme", posting: "We use React and Figma daily." };

  test("names the role and company, and is addressed to the company", () => {
    const l = starterLetter({ items }, resumeOf([now], { target }));
    expect(l.to).toBe("Acme");
    expect(l.greeting).toBe("Dear Acme hiring team,");
    expect(l.closing).toBe("Sincerely,");
    expect(l.body).toMatch(/^I'm writing to apply for the Frontend Engineer role at Acme\./);
    expect(l.body).toMatch(/how I could help Acme\.$/);
  });

  test("uses the most recent job on the resume and its first picked line, as a clause", () => {
    const l = starterLetter({ items }, resumeOf([old, now], { target, picks: { [old.id]: { by: "you" }, [now.id]: { by: "you", bullets: [now.bullets[1].id] } } }));
    expect(l.body).toContain("In my most recent role as Senior Engineer at Fieldnote, I cut load time by half.");
  });

  test("lists skills the job post mentions first, at most three", () => {
    const l = starterLetter({ items }, resumeOf([now, go, sql, react, figma], { target }));
    expect(l.body).toContain("I'd bring experience with React, Figma and Go.");
  });

  test("leaves [brackets] for what only you can say, one per paragraph that needs it", () => {
    const l = starterLetter({ items }, resumeOf([now, go], { target }));
    const paragraphs = l.body.split("\n\n");
    expect(paragraphs).toHaveLength(4);
    expect(paragraphs.slice(0, 3).every((p) => PLACEHOLDER.test(p))).toBe(true);
    expect(PLACEHOLDER.test(paragraphs[3])).toBe(false);
  });

  test("with nothing picked, uses your most recent job anyway and skips skills", () => {
    const l = starterLetter({ items }, resumeOf([], { target }));
    expect(l.body).toContain("as Senior Engineer at Fieldnote");
    expect(l.body).not.toContain("I'd bring experience");
  });

  test("works with no job, no company and an empty library", () => {
    const l = starterLetter({ items: [] }, resumeOf([], { target: { role: "", company: "", posting: "" } }));
    expect(l.to).toBe("");
    expect(l.greeting).toBe("Dear Hiring Manager,");
    expect(l.body).toContain("apply for the [role] role.");
    expect(l.body).toContain("[Describe the work you've done");
    expect(l.body).toContain("help your team.");
  });

  test("a line starting with 'I' is used as it is", () => {
    const mine = experience({ role: "Engineer", org: "Acme", lines: ["I shipped the app"] });
    expect(starterLetter({ items: [mine] }, resumeOf([mine], { target })).body).toContain("at Acme, I shipped the app.");
  });

  test("a line that can't follow 'I' is quoted, with a prompt to reword it", () => {
    const aws = experience({ role: "Engineer", org: "Acme", lines: ["AWS migration for 40 services."] });
    const body = starterLetter({ items: [aws] }, resumeOf([aws], { target })).body;
    expect(body).toContain("at Acme: AWS migration for 40 services. [Say this as a sentence");
    expect(body).not.toContain("I AWS");
  });

  test("a job with no lines asks you to describe it", () => {
    const bare = experience({ role: "Engineer", org: "Acme", lines: [] });
    expect(starterLetter({ items: [bare] }, resumeOf([bare], { target })).body).toContain("at Acme, [describe what you did");
  });
});
