import { describe, expect, test } from "vitest";
import { DEFAULT_SIZE, FIT_RANGE, MANUAL_RANGE, cleanSize, sameSize, sizeAt, sizeVars } from "@/lib/size";
import { resumeFit } from "@/convex/aiFit";

describe("fitting density", () => {
  test("0 is the style as designed, and the ends are the fitting range's ends", () => {
    expect(sizeAt(0)).toEqual(DEFAULT_SIZE);
    expect(sizeAt(-1)).toEqual({ font: FIT_RANGE.font[0], spacing: FIT_RANGE.spacing[0], margin: FIT_RANGE.margin[0] });
    expect(sizeAt(1)).toEqual({ font: FIT_RANGE.font[1], spacing: FIT_RANGE.spacing[1], margin: FIT_RANGE.margin[1] });
  });

  test("goes no further than its ends", () => {
    expect(sizeAt(-5)).toEqual(sizeAt(-1));
    expect(sizeAt(5)).toEqual(sizeAt(1));
  });

  test("grows steadily from tight to loose", () => {
    const steps = [-1, -0.5, 0, 0.5, 1].map(sizeAt);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i].font).toBeGreaterThan(steps[i - 1].font);
      expect(steps[i].margin).toBeGreaterThan(steps[i - 1].margin);
    }
  });

  test("fitting stays inside what can be set by hand", () => {
    for (const k of ["font", "spacing", "margin"] as const) {
      expect(FIT_RANGE[k][0]).toBeGreaterThanOrEqual(MANUAL_RANGE[k][0]);
      expect(FIT_RANGE[k][1]).toBeLessThanOrEqual(MANUAL_RANGE[k][1]);
    }
  });
});

test("a size as sent is kept within the hand-set range, and a missing number is the design's", () => {
  expect(cleanSize({ font: 2, spacing: 0, margin: 0.1 })).toEqual({ font: 1.15, spacing: 1, margin: 0.5 });
  expect(cleanSize({ font: 0.9876, spacing: 1.2, margin: 1 })).toEqual({ font: 0.988, spacing: 1.2, margin: 1 });
});

test("sizes that differ by less than a rounding are the same", () => {
  expect(sameSize(DEFAULT_SIZE, { font: 1.001, spacing: 1, margin: 0.999 })).toBe(true);
  expect(sameSize(DEFAULT_SIZE, { font: 1.01, spacing: 1, margin: 1 })).toBe(false);
});

test("the sheet's CSS variables carry the size", () => {
  expect(sizeVars({ font: 0.95, spacing: 1.1, margin: 0.8 })).toEqual({ "--k-font": "0.95", "--k-space": "1.1", "--k-margin": "0.8" });
});

test("the agents' page figures follow the size", () => {
  const designed = resumeFit("classic", "letter");
  expect(resumeFit("classic", "letter", DEFAULT_SIZE)).toEqual(designed);
  const tight = resumeFit("classic", "letter", sizeAt(-1));
  const loose = resumeFit("classic", "letter", sizeAt(1));
  expect(tight.linesPerPage).toBeGreaterThan(designed.linesPerPage);
  expect(tight.bulletChars).toBeGreaterThan(designed.bulletChars);
  expect(loose.linesPerPage).toBeLessThan(designed.linesPerPage);
  expect(loose.bulletChars).toBeLessThan(designed.bulletChars);
});
