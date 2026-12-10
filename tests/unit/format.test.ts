import { describe, expect, test } from "vitest";
import { addWorkMode, degreeTitle, educationRows, formatMonth, formatRange, plural, relativeTime, stripProtocol, uid, workMode } from "@/lib/format";
import { pdfFilename } from "@/lib/download";

describe("degreeTitle", () => {
  test.each([
    [{ degree: "Bachelor of Science", major: "Computer Science" }, "Bachelor of Science in Computer Science"],
    [{ degree: "B.S. Computer Science" }, "B.S. Computer Science"],
    [{ degree: "MBA", major: " " }, "MBA"],
    [{ degree: "", major: "Computer Science" }, "Computer Science"],
    // A note in brackets goes after the major.
    [{ degree: "Bachelor of Science (First Class Honours)", major: "Computer Science" }, "Bachelor of Science in Computer Science (First Class Honours)"],
    [{ degree: "BSc (Hons)", major: "Physics" }, "BSc in Physics (Hons)"],
  ])("%j reads %j", (item, want) => {
    expect(degreeTitle(item)).toBe(want);
  });
});

describe("educationRows", () => {
  test.each([
    [{ degree: "BSc", major: "Physics", school: "MIT" }, { title: "BSc in Physics", under: "MIT" }],
    // No school: nothing under the degree.
    [{ degree: "BSc", school: " " }, { title: "BSc" }],
    // No degree or major: the school is the title.
    [{ degree: "", major: "", school: "MIT" }, { title: "MIT" }],
  ])("%j prints as %j", (item, want) => {
    expect(educationRows(item)).toEqual(want);
  });
});

describe("formatMonth", () => {
  test.each([
    ["2021-03", "Mar 2021"],
    ["2021-12", "Dec 2021"],
    ["2019", "2019"],
    ["", ""],
    [null, ""],
    [undefined, ""],
  ])("%s → %s", (input, out) => expect(formatMonth(input)).toBe(out));
});

describe("formatRange", () => {
  test.each([
    ["2020-01", null, "Jan 2020 – Present"],
    ["2020-01", "2022-06", "Jan 2020 – Jun 2022"],
    ["2020-01", undefined, "Jan 2020"],
    ["2020-01", "2020-01", "Jan 2020"],
    [undefined, "2021", "2021"],
    [undefined, undefined, ""],
    ["2019", "2021", "2019 – 2021"],
  ])("%s to %s → %s", (start, end, out) => expect(formatRange(start, end)).toBe(out));
});

describe("relativeTime", () => {
  const now = Date.UTC(2026, 5, 15, 12);
  test.each([
    [now - 10_000, "just now"],
    [now - 5 * 60_000, "5 min ago"],
    [now - 60 * 60_000, "1 hour ago"],
    [now - 3 * 3_600_000, "3 hours ago"],
    [now - 24 * 3_600_000, "yesterday"],
    [now - 5 * 86_400_000, "5 days ago"],
    [now + 60_000, "just now"],
  ])("%i → %s", (ts, out) => expect(relativeTime(ts, now)).toBe(out));

  test("older than a month shows the date", () => {
    expect(relativeTime(now - 90 * 86_400_000, now)).toMatch(/2026/);
  });
});

test("plural", () => {
  expect(plural(1, "item")).toBe("1 item");
  expect(plural(0, "item")).toBe("0 items");
  expect(plural(2, "is", "are")).toBe("2 are");
});

test("stripProtocol", () => {
  expect(stripProtocol("https://github.com/a/")).toBe("github.com/a");
  expect(stripProtocol("http://x.dev")).toBe("x.dev");
  expect(stripProtocol("x.dev")).toBe("x.dev");
});

test("uid is prefixed and unique", () => {
  const ids = new Set(Array.from({ length: 1000 }, () => uid("i")));
  expect(ids.size).toBe(1000);
  for (const id of ids) expect(id).toMatch(/^i_[a-z0-9]+$/);
});

describe("pdfFilename", () => {
  test.each([
    ["Alex Kim", "Frontend roles", "alex-kim-frontend-roles.pdf"],
    ["José Núñez", "Résumé #2", "jos-n-ez-r-sum-2.pdf"],
    ["", "Design", "design.pdf"],
    ["", "", "resume.pdf"],
    ["  --  ", "!!!", "resume.pdf"],
  ])("%j + %j → %s", (name, title, out) => expect(pdfFilename(name, title)).toBe(out));
});

describe("how a job is worked", () => {
  test("remote, hybrid and on-site in any case, tidied", () => {
    expect(workMode("remote")).toBe("Remote");
    expect(workMode(" Fully Remote. ")).toBe("Remote");
    expect(workMode("HYBRID")).toBe("Hybrid");
    expect(workMode("onsite")).toBe("On-site");
    expect(workMode("remote (Canada)")).toBe("Remote (Canada)");
    expect(workMode("Remote - Canada")).toBe("Remote (Canada)");
    expect(workMode("Hybrid: Toronto, ON")).toBe("Hybrid (Toronto, ON)");
    expect(workMode("Remote, North America")).toBe("Remote (North America)");
  });

  test("not a line that only starts with the word", () => {
    expect(workMode("Remote team of 12 engineers across three time zones")).toBeNull();
    expect(workMode("Led remote onboarding")).toBeNull();
    expect(workMode("Toronto, ON")).toBeNull();
    // A line that goes on after a dash or colon is still a line.
    expect(workMode("Remote: led a team of 5")).toBeNull();
    expect(workMode("Hybrid – mentored 4 engineers")).toBeNull();
    expect(workMode("Remote - Built APIs")).toBeNull();
    expect(workMode("Remote (worked with 3 teams)")).toBeNull();
  });

  test("goes after the place, once", () => {
    expect(addWorkMode(undefined, "Remote")).toBe("Remote");
    expect(addWorkMode("Toronto, ON", "Remote")).toBe("Toronto, ON · Remote");
    expect(addWorkMode("Remote (US)", "Remote")).toBe("Remote (US)");
  });
});
