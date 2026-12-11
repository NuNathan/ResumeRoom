import { describe, expect, test } from "vitest";
import { resumeMatches } from "@/lib/search";

const resume = (role: string, company: string, title = `${role} at ${company}`) => ({
  title,
  target: { role, company, posting: "" },
});

describe("resumeMatches", () => {
  const stripe = resume("Senior Software Engineer", "Stripe");

  test.each([
    ["", true],
    ["   ", true],
    ["stripe", true],
    ["STRIPE", true],
    ["software", true],
    ["engineer stripe", true],
    ["stripe  senior", true],
    ["eng", true],
    ["google", false],
    ["engineer google", false],
  ])("%j matches: %s", (query, want) => {
    expect(resumeMatches(stripe, query)).toBe(want);
  });

  test("ignores accents either way", () => {
    expect(resumeMatches(resume("Développeur", "Société Générale"), "developpeur societe")).toBe(true);
    expect(resumeMatches(resume("Developer", "Nestle"), "nestlé")).toBe(true);
  });

  test("finds the resume's own name when it differs from the job", () => {
    expect(resumeMatches(resume("", "", "My backup resume"), "backup")).toBe(true);
  });
});
