import { describe, expect, test } from "vitest";
import { findDates, toMonth } from "@/lib/import/parse";

describe("toMonth", () => {
  test.each([
    ["Mar 2021", "2021-03"],
    ["March 2021", "2021-03"],
    ["Sept 2019", "2019-09"],
    ["Sep. 2019", "2019-09"],
    ["dec, 2020", "2020-12"],
    ["Summer 2018", "2018-06"],
    ["Fall '19", "2019-09"],
    ["06/2018", "2018-06"],
    ["6/2018", "2018-06"],
    ["2018-06", "2018-06"],
    ["2018/06", "2018-06"],
    ["2018", "2018"],
    ["nonsense", undefined],
  ])("%s → %s", (raw, out) => expect(toMonth(raw)).toBe(out));
});

describe("findDates", () => {
  test.each([
    ["Jan 2021 – Present", { start: "2021-01", end: null }],
    ["Jan 2021 - Current", { start: "2021-01", end: null }],
    ["Jun 2019 – Feb 2022", { start: "2019-06", end: "2022-02" }],
    ["2019–2021", { start: "2019", end: "2021" }],
    ["06/2018 - 12/2020", { start: "2018-06", end: "2020-12" }],
    ["March 2020 to May 2021", { start: "2020-03", end: "2021-05" }],
    ["2014 — now", { start: "2014", end: null }],
    ["Expected May 2026", { end: "2026-05" }],
    ["Graduated 2018", { end: "2018" }],
    ["Dean's List (2018, 2019)", { end: "2019" }],
  ])("%s", (text, want) => {
    const d = findDates(text);
    expect(d).not.toBeNull();
    expect({ start: d!.start, end: d!.end }).toEqual({ start: undefined, ...want });
  });

  test.each(["Built 3 apps for 40 engineers", "Cut load time by 2.1s", "Version 1999.5 of nothing", "Phone: 555-1234"])(
    "no dates in %j",
    (text) => expect(findDates(text)).toBeNull(),
  );

  test("returns what it matched, so callers can remove it", () => {
    expect(findDates("Engineer | Mar 2021 – Present")!.matched).toEqual(["Mar 2021 – Present"]);
  });
});
