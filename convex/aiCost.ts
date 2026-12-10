/*
 * What a model call cost, estimated from its token counts and list prices. These are
 * estimates for the run log, not a bill: check the providers' pricing pages when they change.
 *
 *   Claude:  https://platform.claude.com/docs/en/about-claude/pricing
 *   Gemini:  https://ai.google.dev/gemini-api/docs/pricing
 *
 * Prices as of December 2026, in US dollars per million tokens.
 */

type Rates = {
  input: number;
  output: number;
  /** Reading a cached prompt prefix. */
  cacheRead: number;
  /** Writing one to the 5-minute cache (1.25 times input). The hour-long cache costs twice input. */
  cacheWrite: number;
  /** Per search the model runs (Gemini's Google Search grounding), in dollars. */
  search?: number;
  /** Different rates once the whole prompt is over `over` tokens. */
  long?: { over: number; rates: Omit<Rates, "long" | "search"> };
};

/** Matched by prefix, so dated or preview names find their model. Longest prefix wins. */
const PRICES: Record<string, Rates> = {
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    cacheWrite: 0.125,
    long: { over: 100_000, rates: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 } },
  },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  // Models Sonnet's refusal fallback may hand over to.
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  // Thinking is billed as output. Flash-Lite has no free grounding allowance.
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5, cacheRead: 0.025, cacheWrite: 0.25, search: 0.014 },
};

export type Tokens = {
  /** Prompt tokens read at the full rate (not from cache). */
  input: number;
  /** Everything generated, thinking included. */
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** How much of `cacheWrite` went to the hour-long cache. */
  cacheWrite1h?: number;
  searches?: number;
};

function ratesFor(model: string): Rates | null {
  const key = Object.keys(PRICES)
    .filter((p) => model === p || model.startsWith(`${p}-`) || model.startsWith(`${p}@`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? PRICES[key] : null;
}

/** The estimated cost in dollars, or null for a model with no price here. */
export function costOf(model: string, t: Tokens): number | null {
  const base = ratesFor(model);
  if (!base) return null;
  const prompt = t.input + t.cacheRead + t.cacheWrite;
  const r = base.long && prompt > base.long.over ? base.long.rates : base;
  const hour = Math.min(t.cacheWrite1h ?? 0, t.cacheWrite);
  const tokens =
    t.input * r.input + t.output * r.output + t.cacheRead * r.cacheRead + (t.cacheWrite - hour) * r.cacheWrite + hour * 2 * r.input;
  return tokens / 1_000_000 + (t.searches ?? 0) * (base.search ?? 0);
}
