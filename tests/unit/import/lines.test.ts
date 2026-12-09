import { describe, expect, test } from "vitest";
import { isLocation, linesFromText, normalize } from "@/lib/import/parse";

describe("normalize", () => {
  test.each([
    ["  •   Built a thing ", "• Built a thing"],
    ["- Built a thing", "• Built a thing"],
    ["* Built a thing", "• Built a thing"],
    [" Built a thing", "• Built a thing"],
    ["1. Built a thing", "• Built a thing"],
    ["Engineer\tJan 2020 – Present", "Engineer | Jan 2020 – Present"],
    ["Engineer      Jan 2020", "Engineer | Jan 2020"],
    ["| leading and trailing |", "leading and trailing"],
    ["Ｆｕｌｌｗｉｄｔｈ", "Fullwidth"],
    ["soft­hyphen", "softhyphen"],
    ["", ""],
  ])("%j → %j", (raw, out) => expect(normalize(raw)).toBe(out));

  test("a dash inside a line isn't a bullet", () => {
    expect(normalize("2019 - 2021")).toBe("2019 - 2021");
  });
});

describe("isLocation", () => {
  test.each(["Portland, OR", "San Francisco, CA", "Denver, CO 80203", "London, UK", "Dublin, Ireland", "Remote", "Hybrid", "New York, NY, USA"])(
    "%s is a place",
    (t) => expect(isLocation(t)).toBe(true),
  );
  test.each(["Senior Engineer", "Acme, Inc", "React, TypeScript", "Built things, fast"])("%s is not", (t) =>
    expect(isLocation(t)).toBe(false),
  );
});

test("linesFromText splits on any line ending", () => {
  expect(linesFromText("a\r\nb\rc\nd").map((l) => l.text)).toEqual(["a", "b", "c", "d"]);
});
