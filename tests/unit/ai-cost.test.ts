import { describe, expect, test } from "vitest";
import { costOf } from "@/convex/aiCost";

const none = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

describe("estimated cost of a model call", () => {
  test("Haiku at its list price, and its higher rate past 100K prompt tokens", () => {
    expect(costOf("claude-haiku-5-5", { ...none, input: 10_000, output: 2_000 })).toBeCloseTo(0.002);
    // Cached prompt tokens count towards the 100K too.
    expect(costOf("claude-haiku-5-5", { ...none, input: 60_000, cacheRead: 50_000, output: 1_000 })).toBeCloseTo(0.03 + 0.0025 + 0.0025);
  });

  test("cache reads and writes have their own rates", () => {
    expect(costOf("claude-sonnet-5-5", { ...none, cacheRead: 1_000_000 })).toBeCloseTo(0.1);
    expect(costOf("claude-sonnet-5-5", { ...none, cacheWrite: 1_000_000 })).toBeCloseTo(2.5);
    // Writing to the hour-long cache costs twice the input price.
    expect(costOf("claude-sonnet-5-5", { ...none, cacheWrite: 1_000_000, cacheWrite1h: 1_000_000 })).toBeCloseTo(4);
    // Part of a write to each: 30,000 tokens at $0.125, 20,000 at $0.20 per million.
    expect(costOf("claude-haiku-5-5", { ...none, cacheWrite: 50_000, cacheWrite1h: 20_000 })).toBeCloseTo(0.00775, 6);
  });

  test("the longest matching name wins, so Sonnet 5.5 isn't priced as Sonnet 5", () => {
    expect(costOf("claude-sonnet-5", { ...none, cacheRead: 1_000_000 })).toBeCloseTo(0.2);
    expect(costOf("claude-opus-5-5", { ...none, output: 1_000_000 })).toBeCloseTo(20);
  });

  test("Gemini's searches are charged each", () => {
    expect(costOf("gemini-3.1-flash-lite", { ...none, input: 4_000, output: 1_000, searches: 3 })).toBeCloseTo(0.001 + 0.0015 + 0.042);
    // A versioned name finds its model.
    expect(costOf("gemini-3.1-flash-lite-001", { ...none, output: 1_000_000 })).toBeCloseTo(1.5);
  });

  test("a model with no price on file is null, not free", () => {
    expect(costOf("claude-something-new", { ...none, input: 5 })).toBeNull();
    expect(costOf("claude-haiku", { ...none, input: 5 })).toBeNull();
  });
});
