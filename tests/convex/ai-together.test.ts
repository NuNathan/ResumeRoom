import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { addJob, noTarget, resume, twoPeople, type Backend } from "../helpers/convex";
import { letterFit, resumeFit } from "@/convex/aiFit";
import { pagesFor, resumeLines, type LibraryItem } from "@/convex/aiPrompt";
import { DEFAULT_SIZE, sizeAt, type SheetSize } from "@/lib/size";

/*
 * Choosing the resume and writing the cover letter in one run, against a fake Claude. Both
 * should start together; the picks should be saved as soon as they're in, while the letter
 * is still being written. Each fake stream can be held part way, and the log records the order.
 */

type Block = { type: string; text: string; cache_control?: { type: string; ttl?: string } };
type Body = { system: string | Block[]; messages: { content: Block[] }[] };
/** The prompt's text, its blocks joined as the model reads them. */
const textOf = (blocks: Block[]) => blocks.map((b) => b.text).join("\n\n");

const fake = vi.hoisted(() => ({
  log: [] as string[],
  /** The answers, as JSON text. */
  picks: "",
  letter: "",
  letterStop: "end_turn",
  /** Each stream waits on its hold before its last piece. */
  holdPicks: async () => {},
  holdLetter: async () => {},
  /** What each was asked. */
  asked: {} as Record<string, string>,
  /** The requests as sent, for checking where the cache breakpoints are. */
  bodies: {} as Record<string, Body>,
  /** What each reports it used, at the end. The letter fell back to Opus 4.8 part way. */
  usage: {
    picks: {
      model: "claude-haiku-5-5",
      usage: { input_tokens: 10_000, output_tokens: 2_000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens_details: { thinking_tokens: 1_500 } },
    },
    letter: {
      model: "claude-opus-4-8",
      usage: {
        input_tokens: 5_000,
        output_tokens: 700,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
        iterations: [
          { type: "message", model: null, input_tokens: 5_000, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
          { type: "fallback_message", model: "claude-opus-4-8", input_tokens: 5_000, output_tokens: 700, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        ],
      },
    },
  },
}));

vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const real = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  type Message = {
    content: { type: string; thinking?: string; text?: string }[];
    stop_reason: string | null;
    model?: string;
    usage?: Record<string, unknown>;
  };
  const stream = (name: string, answer: () => string, hold: () => Promise<void>, stop: () => string) => {
    const final = fake.usage[name as "picks" | "letter"];
    const s = {
      currentMessage: undefined as Message | undefined,
      aborted: false,
      async *[Symbol.asyncIterator]() {
        fake.log.push(`${name}: started`);
        const thinking = { type: "thinking", thinking: `${name} is thinking` };
        s.currentMessage = { content: [thinking], stop_reason: null };
        yield {};
        const text = answer();
        s.currentMessage = { content: [thinking, { type: "text", text: text.slice(0, text.length / 2) }], stop_reason: null };
        yield {};
        await hold();
        if (s.aborted) throw new Error("Request was aborted.");
        s.currentMessage = { content: [thinking, { type: "text", text }], stop_reason: stop(), ...final };
        yield {};
        fake.log.push(`${name}: done`);
      },
      finalMessage: async () => s.currentMessage!,
      abort() {
        fake.log.push(`${name}: stopped`);
        s.aborted = true;
      },
    };
    return s;
  };
  class Anthropic extends real.default {
    constructor(...opts: ConstructorParameters<typeof real.default>) {
      super(...opts);
      Object.assign(this, {
        messages: {
          stream: (body: Body) => {
            fake.asked.picks = textOf(body.messages[0].content);
            fake.bodies.picks = body;
            return stream("picks", () => fake.picks, () => fake.holdPicks(), () => "end_turn");
          },
        },
        beta: {
          messages: {
            stream: (body: Body) => {
              fake.asked.letter = textOf(body.messages[0].content);
              fake.bodies.letter = body;
              return stream("letter", () => fake.letter, () => fake.holdLetter(), () => fake.letterStop);
            },
          },
        },
      });
    }
  }
  return { ...real, default: Anthropic };
});

// Gemini, when a test turns it on, is always too busy: reading and research fail.
vi.mock("@google/genai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@google/genai")>();
  const busy = async () => {
    throw new Error("429 Too Many Requests");
  };
  class GoogleGenAI {
    models = { generateContentStream: busy, generateContent: busy };
  }
  return { ...real, GoogleGenAI };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  Object.assign(fake, { log: [], letterStop: "end_turn", holdPicks: async () => {}, holdLetter: async () => {}, asked: {}, bodies: {} });
});

/** Wait until `done()` holds, for up to three seconds. */
async function until(done: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 150 && !(await done()); i++) await new Promise((r) => setTimeout(r, 20));
}

const letter = { to: "Acme", greeting: "Dear Acme team,", body: "I built dashboards.\n\nI'd like to build yours.", closing: "Sincerely," };

async function startTogether() {
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
  const { t, alice } = await twoPeople();
  const job = await addJob(alice, ["Built the dashboard", "Ran the team"]);
  const id = await alice.mutation(api.resumes.create, {
    title: "Acme",
    target: { ...noTarget, company: "Acme", posting: "Build dashboards in React." },
    maxPages: 2,
  });
  // Started by the mutation; the scheduled copy is held back by fake timers and run here instead.
  vi.useFakeTimers();
  expect(await alice.mutation(api.ai.tailor, { id, letter: true })).toBe("started");
  vi.useRealTimers();
  const r = await resume(alice, id);
  expect(r.ai).toMatchObject({ plan: ["choosing", "writing"] });
  const userId = await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId);
  fake.picks = answer("keep", "Led with the dashboard.");
  fake.letter = JSON.stringify(letter);
  return { t, alice, id, job, args: { userId, resumeId: id, run: r.ai!.id, gemini: false, letter: true } };
}

function answer(style: "keep" | "compact", approach: string) {
  return JSON.stringify({ style, approach, picks: [{ id: "i1", lines: ["i1.1"], reason: "Dashboards" }] });
}

const aiOf = (t: Backend, id: Id<"resumes">) => t.run(async (ctx) => (await ctx.db.get("resumes", id))!.ai);

describe("choosing and writing the cover letter together", () => {
  test("both start at once; the picks are saved while the letter is still being written", async () => {
    const { t, alice, id, job, args } = await startTogether();
    let both: Awaited<ReturnType<typeof aiOf>>;
    fake.holdPicks = async () => {
      await until(() => fake.log.includes("letter: started"));
      await until(async () => (await aiOf(t, id))?.alongside === "writing");
      both = await aiOf(t, id);
    };
    let midway: Awaited<ReturnType<typeof resume>> | undefined;
    fake.holdLetter = async () => {
      await until(async () => (await aiOf(t, id))?.step === "writing");
      midway = await resume(alice, id);
    };
    await t.action(internal.aiRun.tailor, args);

    expect(fake.log.indexOf("letter: started")).toBeLessThan(fake.log.indexOf("picks: done"));
    expect(both!).toMatchObject({ step: "choosing", alongside: "writing" });
    // The picks were on the resume before the letter was finished.
    expect(midway?.ai).toMatchObject({ status: "running", step: "writing" });
    expect(midway?.picks).toEqual({ [job.id]: { by: "ai", bullets: [job.bullets[0]], reason: "Dashboards" } });
    expect(fake.log.indexOf("picks: done")).toBeLessThan(fake.log.indexOf("letter: done"));

    const r = await resume(alice, id);
    expect(r.letter).toEqual(letter);
    expect(r.ai).toMatchObject({ status: "done", note: "Led with the dashboard." });
    expect(r.ai?.letterError).toBeUndefined();
    expect(await alice.query(api.ai.live, { id })).toBeNull();
    // The picker was told the page limit; the writer got the whole library to draw on.
    expect(fake.asked.picks).toContain("Page limit: 2 pages, 106 lines in all.");
    expect(fake.asked.picks).toContain("{title row and location:");
    expect(fake.asked.letter).toContain("One page holds a body of about 400 words");
    expect(fake.asked.letter).toContain("<library>");
    expect(fake.asked.letter).toContain("Ran the team");

    // Logged: one call each, with what it used and cost, and the run's totals.
    const [log] = await t.query(internal.aiLog.recent, { resumeId: id });
    expect(log).toMatchObject({ task: "tailor", status: "done", calls: 2, inputTokens: 20_000, outputTokens: 3_000, thinkingTokens: 1_500 });
    expect(log.job).toEqual({ role: "", company: "Acme", pasted: true });
    expect(log.durationMs).toBeGreaterThanOrEqual(0);
    const picker = log.callLog.find((c) => c.agent === "picker")!;
    expect(picker).toMatchObject({ model: "claude-haiku-5-5", servedBy: "claude-haiku-5-5", status: "ok", inputTokens: 10_000, priced: true });
    expect(picker.costUsd).toBeCloseTo(0.002);
    expect(picker.firstTokenMs).toBeGreaterThanOrEqual(0);
    const writer = log.callLog.find((c) => c.agent === "writer")!;
    // Sonnet's part at Sonnet's rates, the fallback's at Opus 4.8's.
    expect(writer).toMatchObject({ model: "claude-sonnet-5-5", servedBy: "claude-opus-4-8", fellBack: true, outputTokens: 1_000 });
    expect(writer.costUsd).toBeCloseTo(0.013 + 0.0425);
    expect(log.costUsd).toBeCloseTo(0.002 + 0.013 + 0.0425);
  });

  test("both prompts are cached where they repeat: the library across jobs, the job and resume across tries", async () => {
    const { t, args } = await startTogether();
    await t.action(internal.aiRun.tailor, args);
    const marks = (blocks: Block[]) => blocks.map((b) => b.cache_control?.ttl ?? (b.cache_control ? "5m" : null));

    const picks = fake.bodies.picks;
    // The instructions are the same for everyone; then the library, then the job, then the request.
    expect(marks(picks.system as Block[])).toEqual(["1h"]);
    const [library, job, request] = picks.messages[0].content;
    expect(marks(picks.messages[0].content)).toEqual(["1h", "5m", null]);
    expect(library.text).toMatch(/^<library>/);
    expect(job.text).toMatch(/^<job>/);
    expect(request.text).toContain("Page limit:");

    const letter = fake.bodies.letter;
    // Too short to cache alone, so it's cached with the job.
    expect(typeof letter.system).toBe("string");
    expect(marks(letter.messages[0].content)).toEqual(["5m", "5m", null]);
    expect(letter.messages[0].content[0].text).toMatch(/^<applicant>/);
    expect(letter.messages[0].content[2].text).toContain("One page holds");
  });

  test("a letter that doesn't come is reported, and the picks stay", async () => {
    const { t, alice, id, job, args } = await startTogether();
    fake.letterStop = "refusal";
    await t.action(internal.aiRun.tailor, args);

    const r = await resume(alice, id);
    expect(r.picks).toEqual({ [job.id]: { by: "ai", bullets: [job.bullets[0]], reason: "Dashboards" } });
    expect(r.letter).toBeUndefined();
    expect(r.ai).toMatchObject({ status: "done", letterError: "Claude wouldn't write this letter. Try the template instead." });
    const [log] = await t.query(internal.aiLog.recent, { resumeId: id });
    expect(log).toMatchObject({ status: "done", letterError: "Claude wouldn't write this letter. Try the template instead." });
    expect(log.callLog.find((c) => c.agent === "writer")).toMatchObject({ status: "refused", stopReason: "refusal" });
  });

  test("when the picks fail, the letter stops and the one there stays", async () => {
    const { t, alice, id, args } = await startTogether();
    const mine = { to: "Acme", greeting: "Hi,", body: "My own words.", closing: "Thanks," };
    await t.run((ctx) => ctx.db.patch("resumes", id, { letter: mine }));
    fake.picks = "not an answer";
    fake.holdLetter = () => until(() => fake.log.includes("letter: stopped"));
    await t.action(internal.aiRun.tailor, args);

    expect(fake.log).toContain("letter: stopped");
    expect(fake.log).not.toContain("letter: done");
    const r = await resume(alice, id);
    expect(r.letter).toEqual(mine);
    expect(r.ai).toMatchObject({ status: "error" });
    const [log] = await t.query(internal.aiLog.recent, { resumeId: id });
    expect(log.callLog.find((c) => c.agent === "writer")).toMatchObject({ status: "stopped" });
  });

  test("a run that's ended partway doesn't save its letter", async () => {
    const { t, alice, id, args } = await startTogether();
    fake.holdLetter = async () => {
      await until(() => fake.log.includes("picks: done"));
      await t.mutation(internal.ai.fail, { resumeId: id, run: args.run, error: "Replaced" });
    };
    fake.holdPicks = () => until(() => fake.log.includes("letter: started"));
    await t.action(internal.aiRun.tailor, args);

    const r = await resume(alice, id);
    expect(r.letter).toBeUndefined();
    expect(r.ai).toMatchObject({ status: "error", error: "Replaced" });
    expect((await t.query(internal.aiLog.recent, { resumeId: id }))[0]).toMatchObject({ status: "error", error: "Replaced" });
  });
});

describe("the style", () => {
  test("Haiku can switch the resume to Compact: the page shows it while choosing, and it's saved and said", async () => {
    const { t, alice, id, args } = await startTogether();
    fake.picks = answer("compact", "Led with the dashboard.");
    let midway: Awaited<ReturnType<typeof alice.query<typeof api.ai.live>>> | undefined;
    fake.holdPicks = async () => {
      await until(async () => (await alice.query(api.ai.live, { id }))?.template === "compact");
      midway = await alice.query(api.ai.live, { id });
    };
    await t.action(internal.aiRun.tailor, args);

    expect(midway?.template).toBe("compact");
    const r = await resume(alice, id);
    expect(r.template).toBe("compact");
    expect(r.ai?.note).toBe("Led with the dashboard. Switched to the Compact style to fit more.");
    // It planned with both styles' figures.
    const compact = resumeFit("compact", "letter");
    expect(fake.asked.picks).toContain("The resume's style is Classic.");
    expect(fake.asked.picks).toContain(`In Compact, the page limit is 2 pages, ${2 * compact.linesPerPage} lines in all.`);
  });

  /** Jobs added until the picks take two pages in Classic, at a size, by the server's estimate. */
  async function twoClassicPages(alice: Awaited<ReturnType<typeof startTogether>>["alice"], size: SheetSize) {
    const line = (k: number, j: number) => `Shipped the ${k}.${j} release of the reporting service, cutting load time for customers by a third`;
    const item = (k: string, org: string, lines: string[]) =>
      ({ id: k as Id<"items">, kind: "experience", role: "Engineer", org, start: "2020-01", end: null, tags: [], bullets: lines.map((text, j) => ({ id: `${k}.${j}` as Id<"bullets">, text })) }) as LibraryItem;
    // The job startTogether added, then more.
    const lib: LibraryItem[] = [item("first", "Acme", ["Built the dashboard", "Ran the team"])];
    const est = (tmpl: "classic" | "compact", at = size) => {
      const fit = resumeFit(tmpl, "letter", at);
      return pagesFor(resumeLines(lib, new Map(lib.map((i) => [i.id, undefined])), fit), fit);
    };
    for (let k = 0; est("classic") < 2; k++) {
      lib.push(item(`j${k}`, `Co ${k}`, [0, 1, 2].map((j) => line(k, j))));
    }
    for (const i of lib.slice(1)) await addJob(alice, i.bullets!.map((b) => b.text), { org: (i as { org: string }).org });
    fake.picks = JSON.stringify({
      style: "keep",
      approach: "Led with the reporting work.",
      picks: lib.map((_, n) => ({ id: `i${n + 1}`, lines: null, reason: "Relevant" })),
    });
    return est;
  }

  test("when Compact would save a page and Haiku kept the style anyway, the server switches", async () => {
    const { t, alice, id, args } = await startTogether();
    // Fitting to the page can tighten a little, so this has to take two pages even then.
    const est = await twoClassicPages(alice, sizeAt(-1));
    expect(est("compact")).toBe(1);
    await t.action(internal.aiRun.tailor, args);
    const r = await resume(alice, id);
    expect(r.template).toBe("compact");
    expect(r.ai?.note).toBe("Led with the reporting work. Switched to the Compact style so it fits on one page.");
  });

  test("when fitting to the page pulls Classic onto one page anyway, it stays Classic", async () => {
    const { t, alice, id, args } = await startTogether();
    const est = await twoClassicPages(alice, DEFAULT_SIZE);
    // Two pages as designed, one once fitting tightens it.
    expect(est("classic", sizeAt(-1))).toBe(1);
    await t.action(internal.aiRun.tailor, args);
    expect((await resume(alice, id)).template).toBe("classic");
  });

  test("with fitting turned off, those same picks do switch to Compact", async () => {
    const { t, alice, id, args } = await startTogether();
    await alice.mutation(api.resumes.update, { id, autoFit: false });
    const est = await twoClassicPages(alice, DEFAULT_SIZE);
    expect(est("classic", sizeAt(-1))).toBe(1);
    await t.action(internal.aiRun.tailor, args);
    expect((await resume(alice, id)).template).toBe("compact");
  });

  test("keeping the style leaves it as it was", async () => {
    const { t, alice, id, args } = await startTogether();
    await alice.mutation(api.resumes.update, { id, template: "modern" });
    await t.action(internal.aiRun.tailor, args);
    expect((await resume(alice, id)).template).toBe("modern");
    expect(fake.asked.picks).toContain("The resume's style is Modern.");
  });

  test("a Compact resume isn't offered Compact again", async () => {
    const { t, alice, id, args } = await startTogether();
    await alice.mutation(api.resumes.update, { id, template: "compact" });
    fake.picks = answer("compact", "Led with the dashboard.");
    await t.action(internal.aiRun.tailor, args);
    expect(fake.asked.picks).toContain("already Compact");
    expect(fake.asked.picks).not.toContain("In Compact, the page limit");
    const r = await resume(alice, id);
    expect(r.template).toBe("compact");
    expect(r.ai?.note).toBe("Led with the dashboard.");
  });

  test("the letter is fitted to its own style, not the resume's", async () => {
    const { t, alice, id, args } = await startTogether();
    await alice.mutation(api.resumes.update, { id, letterTemplate: "compact" });
    await t.action(internal.aiRun.tailor, args);
    const words = letterFit("compact", "letter").words;
    expect(words).not.toBe(letterFit("classic", "letter").words);
    expect(fake.asked.letter).toContain(`One page holds a body of about ${words} words`);
    const r = await resume(alice, id);
    expect(r).toMatchObject({ template: "classic", letterTemplate: "compact" });
  });
});

describe("with nothing to go on but the link", () => {
  async function startLetter(target: typeof noTarget, gemini: boolean) {
    vi.stubEnv("GEMINI_API_KEY", gemini ? "gm-test" : "");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const { t, alice } = await twoPeople();
    await addJob(alice, ["Built the dashboard"]);
    const id = await alice.mutation(api.resumes.create, { title: "Acme", target });
    vi.useFakeTimers();
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "" })).toBe("started");
    vi.useRealTimers();
    const r = await resume(alice, id);
    const userId = await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId);
    fake.letter = JSON.stringify(letter);
    return { t, alice, id, args: { userId, resumeId: id, run: r.ai!.id, gemini, notes: "" } };
  }
  const link = { ...noTarget, company: "Acme", url: "https://www.linkedin.com/jobs/view/1" };

  test("a letter isn't written from a link that wasn't read", async () => {
    const { t, alice, id, args } = await startLetter(link, false);
    await t.action(internal.aiRun.letter, args);
    expect(fake.log).not.toContain("letter: started");
    expect((await resume(alice, id)).ai).toMatchObject({ status: "error", error: expect.stringMatching(/Couldn't read the job post at that link/) });
  });

  test("when reading fails, it says why instead of writing", async () => {
    const { t, alice, id, args } = await startLetter(link, true);
    await t.action(internal.aiRun.letter, args);
    expect(fake.log).not.toContain("letter: started");
    expect((await resume(alice, id)).ai?.status).toBe("error");
  });

  test("with the post pasted, the letter is written, and says what was missed", async () => {
    const { t, alice, id, args } = await startLetter({ ...link, posting: "Build dashboards in React." }, true);
    await t.action(internal.aiRun.letter, args);
    const r = await resume(alice, id);
    expect(r.letter).toEqual(letter);
    expect(r.ai).toMatchObject({ status: "done", note: expect.stringMatching(/^Couldn't read the job post or research the company this time/) });
  });
});
