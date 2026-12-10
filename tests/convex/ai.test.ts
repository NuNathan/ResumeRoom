import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { pickPrompt, promptText } from "@/convex/aiPrompt";
import { TIMED_OUT } from "@/convex/aiPlan";
import { resumeFit } from "@/convex/aiFit";
import type { Id } from "@/convex/_generated/dataModel";
import type { CompanyResearch, JobSummary } from "@/convex/validators";
import { addJob, backend, newResume, noTarget, resume, signUp, skill, twoPeople, type Backend, type Client } from "../helpers/convex";

/*
 * Starting AI runs and keeping what the agents find. The actions that call Gemini and
 * Claude are scheduled but never run here (timers are faked), so nothing leaves the
 * machine; their results are fed in through the same internal mutations they use.
 */

const summary = (over: Partial<JobSummary> = {}): JobSummary => ({
  source: "https://jobs.acme.com/1",
  summary: "Build the dashboard.",
  responsibilities: [],
  requirements: ["React"],
  niceToHave: [],
  keywords: [],
  at: 1,
  ...over,
});
const research: CompanyResearch = {
  name: "Acme",
  summary: "Acme makes rockets.",
  values: [],
  notes: [],
  sources: [{ title: "Acme", url: "https://acme.com" }],
  at: 1,
};

type Target = { role: string; company: string; posting: string; url?: string };

/** Both agents' keys set (or just the ones given), two people signed up, timers faked. */
async function aiOn(keys: { gemini?: boolean; claude?: boolean } = { gemini: true, claude: true }) {
  vi.stubEnv("GEMINI_API_KEY", keys.gemini ? "gm-test" : "");
  vi.stubEnv("ANTHROPIC_API_KEY", keys.claude ? "sk-ant-test" : "");
  const people = await twoPeople();
  vi.useFakeTimers();
  return people;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function runOf(as: Client, id: Id<"resumes">) {
  const r = await resume(as, id);
  if (!r.ai) throw new Error("No AI run");
  return r.ai;
}

async function create(as: Client, target: Target = noTarget, title = "Resume") {
  return await as.mutation(api.resumes.create, { title, target });
}

describe("starting", () => {
  test("without keys, each says it's off and changes nothing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const t = backend();
    const a = await signUp(t, "alice@example.com");
    const id = await create(a, { ...noTarget, url: "https://jobs.acme.com/1" });
    expect(await a.mutation(api.ai.readJob, { id })).toBe("off");
    expect(await a.mutation(api.ai.tailor, { id })).toBe("off");
    expect(await a.mutation(api.ai.writeLetter, { id, notes: "" })).toBe("off");
    expect((await resume(a, id)).ai).toBeUndefined();
  });

  test("a run plans the agents it needs and won't start twice", async () => {
    const { alice } = await aiOn();
    const id = await create(alice, { ...noTarget, company: "Acme", url: "https://jobs.acme.com/1" });
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("started");
    expect(await runOf(alice, id)).toMatchObject({
      task: "tailor",
      status: "running",
      plan: ["reading", "researching", "choosing"],
      step: "reading",
    });
    // An answer rather than an error, so nothing is logged to the browser's console.
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "" })).toEqual({ refused: expect.stringMatching(/already working/) });
  });

  test("without Gemini, Claude works from what's there", async () => {
    const { alice } = await aiOn({ claude: true });
    const id = await create(alice, { ...noTarget, url: "https://jobs.acme.com/1" });
    expect(await alice.mutation(api.ai.readJob, { id })).toBe("off");
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("started");
    expect((await runOf(alice, id)).plan).toEqual(["choosing"]);
  });

  test("reading a job that's already been read does nothing", async () => {
    const { t, alice } = await aiOn();
    const id = await create(alice, { ...noTarget, company: "Acme", url: "https://jobs.acme.com/1" });
    await alice.mutation(api.ai.readJob, { id });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.saveJob, { resumeId: id, run, summary: summary(), found: { role: "Engineer", company: "Acme" } });
    await t.mutation(internal.ai.saveCompany, { resumeId: id, run, research });
    await t.mutation(internal.ai.finish, { resumeId: id, run });
    expect(await alice.mutation(api.ai.readJob, { id })).toBe("current");
    expect((await runOf(alice, id)).status).toBe("done");
  });

  test("only on your own resumes", async () => {
    const { alice, bob } = await aiOn();
    const id = await newResume(alice);
    await expect(bob.mutation(api.ai.tailor, { id })).rejects.toThrow(/no longer exists/);
  });

  test("a link that isn't one is caught before anything runs", async () => {
    const { alice } = await aiOn();
    const id = await create(alice, { ...noTarget, url: "not a link" });
    expect(await alice.mutation(api.ai.readJob, { id })).toEqual({ refused: expect.stringMatching(/link doesn't look right/) });
  });

  test("a link is only checked when it's what gets read: pasted text is read instead", async () => {
    const { alice } = await aiOn();
    const id = await create(alice, { ...noTarget, url: "acme", posting: "Build dashboards in React." });
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("started");
  });

  test("a run that never reports back is ended when its time is up", async () => {
    const { t, alice } = await aiOn();
    const id = await create(alice, { ...noTarget, posting: "Build dashboards in React." });
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.find((f) => f.name.includes("expire"))).toMatchObject({ args: [{ resumeId: id, run }] });

    await t.mutation(internal.ai.expire, { resumeId: id, run });
    expect(await runOf(alice, id)).toMatchObject({ status: "error", error: TIMED_OUT });
    expect((await t.query(internal.aiLog.recent, { resumeId: id }))[0]).toMatchObject({ status: "error", error: TIMED_OUT });
    // Another can start right away.
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("started");
  });

  test("a run that finished in time is left alone", async () => {
    const { t, alice } = await aiOn();
    const id = await create(alice, { ...noTarget, posting: "Build dashboards in React." });
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.finish, { resumeId: id, run });
    await t.mutation(internal.ai.expire, { resumeId: id, run });
    expect((await runOf(alice, id)).status).toBe("done");
  });

  test("is rate-limited per person", async () => {
    const { t, alice, bob } = await aiOn();
    const id = await newResume(alice);
    for (let n = 0; n < 15; n++) {
      await alice.mutation(api.ai.tailor, { id });
      await t.mutation(internal.ai.fail, { resumeId: id, run: (await runOf(alice, id)).id, error: "x" });
    }
    expect(await alice.mutation(api.ai.tailor, { id })).toEqual({ refused: expect.stringMatching(/used AI a lot today/) });
    expect(await bob.mutation(api.ai.tailor, { id: await newResume(bob) })).toBe("started");
  });
});

describe("the job post reader's results", () => {
  async function read(t: Backend, as: Client, target: Target, title: string, found: { role: string; company: string }) {
    const id = await create(as, target, title);
    await as.mutation(api.ai.readJob, { id });
    const run = (await runOf(as, id)).id;
    const now = await t.mutation(internal.ai.saveJob, { resumeId: id, run, summary: summary(), found });
    return { id, now, r: await resume(as, id) };
  }

  test("a resume started from just a link gets its title, company and summary", async () => {
    const { t, alice } = await aiOn();
    const { now, r } = await read(t, alice, { ...noTarget, url: "https://jobs.acme.com/1" }, "New application", {
      role: "Frontend Engineer",
      company: "Acme",
    });
    expect(now).toEqual({ role: "Frontend Engineer", company: "Acme" });
    expect(r).toMatchObject({
      title: "Acme, Frontend Engineer",
      target: { role: "Frontend Engineer", company: "Acme", url: "https://jobs.acme.com/1" },
      jobSummary: { summary: "Build the dashboard.", requirements: ["React"] },
    });
    expect(r.jobSummary?.note).toBeUndefined();
  });

  test("a company you typed stays when the post names it differently", async () => {
    const { t, alice } = await aiOn();
    const { r } = await read(t, alice, { role: "Engineer", company: "Acme", posting: "", url: "https://jobs.acme.com/1" }, "My title", {
      role: "Senior Frontend Engineer",
      company: "ACME Corporation",
    });
    expect(r).toMatchObject({ title: "My title", target: { role: "Engineer", company: "Acme" } });
    expect(r.jobSummary?.note).toBeUndefined();
  });

  test("a company you typed is replaced when the post is from a clearly different one, and it says so", async () => {
    const { t, alice } = await aiOn();
    const { now, r } = await read(t, alice, { role: "Engineer", company: "Acme", posting: "", url: "https://jobs.globex.com/1" }, "Acme, Engineer", {
      role: "Engineer",
      company: "Globex",
    });
    expect(now).toEqual({ role: "Engineer", company: "Globex" });
    expect(r).toMatchObject({ title: "Globex, Engineer", target: { company: "Globex" } });
    expect(r.jobSummary?.note).toMatch(/from Globex, not Acme/);
  });

  test("a post that couldn't be read changes nothing you typed", async () => {
    const { t, alice } = await aiOn();
    const id = await create(alice, { ...noTarget, company: "Acme", url: "https://jobs.acme.com/1" });
    await alice.mutation(api.ai.readJob, { id });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.saveJob, { resumeId: id, run, summary: summary({ summary: "", note: "Couldn't read the job post" }) });
    expect(await resume(alice, id)).toMatchObject({ target: { company: "Acme" }, jobSummary: { note: "Couldn't read the job post" } });
  });
});

describe("other results", () => {
  test("AI picks replace earlier AI picks; yours stay; lines from elsewhere are dropped", async () => {
    const { t, alice } = await aiOn();
    const job = await addJob(alice, ["a", "b", "c"]);
    const other = await addJob(alice, ["x"]);
    const ts = await alice.mutation(api.items.save, { data: skill("TypeScript") });
    const go = await alice.mutation(api.items.save, { data: skill("Go") });
    const id = await newResume(alice, [{ itemId: go }]);
    await alice.mutation(api.resumes.setPicks, { id, picks: [{ itemId: go, by: "you" }, { itemId: other.id, by: "ai", reason: "old" }] });
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;

    await t.mutation(internal.ai.finishTailor, {
      userId: await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId),
      resumeId: id,
      run,
      approach: "Led with frontend work.",
      picks: [
        { itemId: job.id, bullets: [job.bullets[0], other.bullets[0]], reason: "Frontend lead" },
        { itemId: ts, reason: "Named in the post" },
        { itemId: go, reason: "Should not replace yours" },
      ],
    });
    const r = await resume(alice, id);
    expect(r.picks).toEqual({
      [job.id]: { by: "ai", bullets: [job.bullets[0]], reason: "Frontend lead" },
      [ts]: { by: "ai", reason: "Named in the post" },
      [go]: { by: "you" },
    });
    expect(r.ai).toMatchObject({ status: "done", note: "Led with frontend work." });
  });

  test("lines you added under an earlier AI pick stay through the next run", async () => {
    const { t, alice } = await aiOn();
    const kept = await addJob(alice, ["a", "b", "c"]);
    const dropped = await addJob(alice, ["x", "y"]);
    const id = await newResume(alice);
    await alice.mutation(api.resumes.setPicks, {
      id,
      picks: [
        { itemId: kept.id, by: "ai", bullets: [kept.bullets[0], kept.bullets[2]], yours: [kept.bullets[2]], reason: "old" },
        { itemId: dropped.id, by: "ai", bullets: [dropped.bullets[0], dropped.bullets[1]], yours: [dropped.bullets[1]], reason: "old" },
      ],
    });
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.finishTailor, {
      userId: await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId),
      resumeId: id,
      run,
      approach: "",
      // Picks the first job again with another line, and leaves the second out.
      picks: [{ itemId: kept.id, bullets: [kept.bullets[1]], reason: "new" }],
    });
    expect((await resume(alice, id)).picks).toEqual({
      [kept.id]: { by: "ai", bullets: [kept.bullets[1], kept.bullets[2]], yours: [kept.bullets[2]], reason: "new" },
      // Only your line was left on it, so it's yours now.
      [dropped.id]: { by: "you", bullets: [dropped.bullets[1]] },
    });
  });

  test("Haiku is told which lines are yours", async () => {
    const prompt = promptText(pickPrompt({
      target: { role: "Engineer", company: "Acme", posting: "Go" },
      library: "",
      theirs: [],
      theirLines: ["i2.3"],
      pages: 1,
      fit: resumeFit("classic", "letter"),
      style: "Classic",
      order: [],
    }));
    expect(prompt).toContain("The applicant also added these lines themselves, under items picked for them before, and they stay too: i2.3.");
  });

  test("an older run's answers are ignored", async () => {
    const { t, alice } = await aiOn();
    const id = await create(alice, { ...noTarget, company: "Acme" });
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.fail, { resumeId: id, run, error: "Claude is busy right now." });
    expect(await runOf(alice, id)).toMatchObject({ status: "error", error: "Claude is busy right now." });
    await alice.mutation(api.ai.tailor, { id });
    await t.mutation(internal.ai.saveCompany, { resumeId: id, run, research });
    await t.mutation(internal.ai.finishLetter, { resumeId: id, run, letter: { to: "", greeting: "Hi", body: "Old", closing: "Bye" } });
    const r = await resume(alice, id);
    expect(r.companyResearch).toBeUndefined();
    expect(r.letter).toBeUndefined();
    expect(r.ai).toMatchObject({ status: "running" });
  });

  test("a written letter replaces the current one", async () => {
    const { t, alice } = await aiOn();
    const id = await newResume(alice);
    await alice.mutation(api.resumes.update, { id, letter: { to: "", greeting: "Hi", body: "Mine", closing: "Bye" } });
    await alice.mutation(api.ai.writeLetter, { id, notes: "Mention the rockets" });
    const run = (await runOf(alice, id)).id;
    const letter = { to: "Acme", greeting: "Dear Acme team,", body: "One.\n\nTwo.", closing: "Sincerely," };
    await t.mutation(internal.ai.finishLetter, { resumeId: id, run, letter });
    expect(await resume(alice, id)).toMatchObject({ letter, ai: { task: "letter", status: "done" } });
  });

  test("duplicating keeps what AI found out", async () => {
    const { t, alice } = await aiOn();
    const id = await create(alice, { ...noTarget, company: "Acme" });
    await alice.mutation(api.ai.readJob, { id });
    await t.mutation(internal.ai.saveCompany, { resumeId: id, run: (await runOf(alice, id)).id, research });
    const copy = await alice.mutation(api.resumes.duplicate, { id });
    expect((await resume(alice, copy)).companyResearch).toEqual(research);
  });
});

describe("picking and writing together", () => {
  test("the plan has both, and the picks are saved while the letter is still being written", async () => {
    const { t, alice } = await aiOn();
    const job = await addJob(alice, ["a", "b"]);
    const id = await create(alice, { ...noTarget, company: "Acme" });
    await t.run(async (ctx) => await ctx.db.patch("resumes", id, { companyResearch: research }));
    expect(await alice.mutation(api.ai.tailor, { id, letter: true })).toBe("started");
    const run = await runOf(alice, id);
    expect(run.plan).toEqual(["choosing", "writing"]);
    const userId = await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId);

    const pick = { itemId: job.id, reason: "Frontend lead" };
    const draft = { to: "", greeting: "Dear Acme team,", body: "I bui", closing: "" };
    await t.mutation(internal.ai.stream, { resumeId: id, run: run.id, thinking: "Picking", picks: [pick] });
    await t.mutation(internal.ai.stream, { resumeId: id, run: run.id, letterThinking: "Writing", letter: draft });
    expect(await alice.query(api.ai.live, { id })).toEqual({
      run: run.id,
      thinking: "Picking",
      letterThinking: "Writing",
      picks: [pick],
      letter: draft,
    });

    // The picks land; what was streamed of them goes, the letter's keeps coming.
    await t.mutation(internal.ai.savePicks, { userId, resumeId: id, run: run.id, picks: [pick] });
    expect((await resume(alice, id)).picks).toEqual({ [job.id]: { by: "ai", reason: "Frontend lead" } });
    expect(await alice.query(api.ai.live, { id })).toEqual({ run: run.id, thinking: "", letterThinking: "Writing", letter: draft });
    expect((await runOf(alice, id)).status).toBe("running");

    const letter = { to: "Acme", greeting: "Dear Acme team,", body: "I built it.", closing: "Sincerely," };
    await t.mutation(internal.ai.saveLetter, { resumeId: id, run: run.id, letter });
    await t.mutation(internal.ai.finish, { resumeId: id, run: run.id, note: "Led with frontend." });
    const r = await resume(alice, id);
    expect(r.letter).toEqual(letter);
    expect(r.ai).toMatchObject({ status: "done", note: "Led with frontend." });
    expect(await alice.query(api.ai.live, { id })).toBeNull();
  });

  test("a letter that didn't come says why, and an older run's saves are ignored", async () => {
    const { t, alice } = await aiOn();
    const id = await newResume(alice);
    await alice.mutation(api.ai.tailor, { id, letter: true });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.finish, { resumeId: id, run, note: "Done.", letterError: "Claude is busy right now." });
    expect(await runOf(alice, id)).toMatchObject({ status: "done", letterError: "Claude is busy right now." });
    await t.mutation(internal.ai.saveLetter, { resumeId: id, run, letter: { to: "", greeting: "Hi", body: "Late", closing: "" } });
    expect((await resume(alice, id)).letter).toBeUndefined();
  });
});

describe("the page limit", () => {
  test("is kept between one and three pages, and the picker is told it", async () => {
    const { t, alice } = await aiOn();
    const id = await alice.mutation(api.resumes.create, { title: "Long", target: noTarget, maxPages: 9 });
    expect((await resume(alice, id)).maxPages).toBe(3);
    await alice.mutation(api.resumes.update, { id, maxPages: 0 });
    expect((await resume(alice, id)).maxPages).toBe(1);
    await alice.mutation(api.resumes.update, { id, maxPages: 2 });
    const copy = await alice.mutation(api.resumes.duplicate, { id });
    expect((await resume(alice, copy)).maxPages).toBe(2);

    await alice.mutation(api.ai.tailor, { id });
    const userId = await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId);
    const data = await t.query(internal.ai.context, { userId, resumeId: id, run: (await runOf(alice, id)).id });
    expect(data?.maxPages).toBe(2);
  });
});

describe("the run log", () => {
  const call = (userId: Id<"users">, resumeId: Id<"resumes">, run: string, costUsd: number) => ({
    userId,
    resumeId,
    run,
    agent: "picker" as const,
    provider: "anthropic" as const,
    model: "claude-haiku-5-5",
    status: "ok" as const,
    startedAt: 1,
    durationMs: 900,
    priced: true,
    inputTokens: 1_000,
    outputTokens: 200,
    thinkingTokens: 50,
    cacheReadTokens: 300,
    cacheWriteTokens: 0,
    searches: 0,
    costUsd,
  });

  test("starts with the run, adds up its calls, and ends as the run did", async () => {
    const { t, alice } = await aiOn();
    const id = await create(alice, { role: "Engineer", company: "Acme", posting: "", url: "https://jobs.acme.com/1" });
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    const userId = await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId);
    let [log] = await t.query(internal.aiLog.recent, {});
    expect(log).toMatchObject({
      run,
      task: "tailor",
      status: "running",
      plan: ["reading", "researching", "choosing"],
      job: { role: "Engineer", company: "Acme", url: "https://jobs.acme.com/1", pasted: false },
      calls: 0,
    });

    await t.mutation(internal.aiLog.call, call(userId, id, run, 0.002));
    await t.mutation(internal.aiLog.call, call(userId, id, run, 0.003));
    await t.mutation(internal.ai.fail, { resumeId: id, run, error: "Claude is busy right now." });
    await t.mutation(internal.aiLog.endRun, { resumeId: id, run });
    [log] = await t.query(internal.aiLog.recent, { userId });
    expect(log).toMatchObject({ status: "error", error: "Claude is busy right now.", calls: 2, inputTokens: 2_000, cacheReadTokens: 600 });
    expect(log.costUsd).toBeCloseTo(0.005);
    expect(log.callLog).toHaveLength(2);
    expect(log.endedAt).toBeGreaterThanOrEqual(log.startedAt);

    // A call that comes in late still counts; a second end changes nothing.
    await t.mutation(internal.aiLog.call, call(userId, id, run, 0.001));
    await t.mutation(internal.aiLog.endRun, { resumeId: id, run });
    [log] = await t.query(internal.aiLog.recent, { resumeId: id });
    expect(log).toMatchObject({ status: "error", calls: 3 });
  });

  test("a run whose resume was deleted ends as stopped, and its log stays", async () => {
    const { t, alice } = await aiOn();
    const id = await newResume(alice);
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    await alice.mutation(api.resumes.remove, { id });
    await t.mutation(internal.aiLog.endRun, { resumeId: id, run });
    expect((await t.query(internal.aiLog.recent, {}))[0]).toMatchObject({ run, status: "stopped" });
  });

  test("nothing is logged when nothing runs", async () => {
    const { t, alice } = await aiOn({ gemini: true });
    const id = await newResume(alice);
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("off");
    expect(await t.query(internal.aiLog.recent, {})).toEqual([]);
  });
});

describe("progress", () => {
  test("two steps can be under way at once, and the company being researched is named", async () => {
    const { t, alice } = await aiOn();
    const id = await create(alice, { ...noTarget, url: "https://jobs.acme.com/1" });
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.step, { resumeId: id, run, step: "reading", alongside: "researching", company: " Acme " });
    expect(await runOf(alice, id)).toMatchObject({ step: "reading", alongside: "researching", company: "Acme" });
    // Reading's done; research goes on, still for Acme.
    await t.mutation(internal.ai.step, { resumeId: id, run, step: "researching" });
    const now = await runOf(alice, id);
    expect(now).toMatchObject({ step: "researching", company: "Acme" });
    expect(now.alongside).toBeUndefined();
  });
});

describe("what a run has so far", () => {
  const liveRows = (t: Backend) => t.run(async (ctx) => await ctx.db.query("aiLive").take(10));

  test("thinking and picks show while it runs, only to the owner, and go when it lands", async () => {
    const { t, alice, bob } = await aiOn();
    const job = await addJob(alice, ["a", "b"]);
    const id = await newResume(alice);
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    expect(await alice.query(api.ai.live, { id })).toBeNull();

    expect(await t.mutation(internal.ai.stream, { resumeId: id, run, thinking: "The post wants React." })).toBe(true);
    const pick = { itemId: job.id, bullets: [job.bullets[1]], reason: "React work" };
    expect(await t.mutation(internal.ai.stream, { resumeId: id, run, picks: [pick] })).toBe(true);
    // Each part keeps its latest; one doesn't wipe the other.
    expect(await alice.query(api.ai.live, { id })).toEqual({ run, thinking: "The post wants React.", picks: [pick] });
    expect(await bob.query(api.ai.live, { id })).toBeNull();

    await t.mutation(internal.ai.finishTailor, {
      userId: await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId),
      resumeId: id,
      run,
      approach: "",
      picks: [pick],
    });
    expect(await alice.query(api.ai.live, { id })).toBeNull();
    expect(await liveRows(t)).toEqual([]);
  });

  test("only the latest thinking is kept", async () => {
    const { t, alice } = await aiOn();
    const id = await newResume(alice);
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.stream, { resumeId: id, run, thinking: `${"x".repeat(9000)}the end` });
    const live = await alice.query(api.ai.live, { id });
    expect(live?.thinking.length).toBe(6000);
    expect(live?.thinking.endsWith("the end")).toBe(true);
  });

  test("a replaced or failed run stops: it's told so, and what it had is gone", async () => {
    const { t, alice } = await aiOn();
    const id = await newResume(alice);
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    const first = (await runOf(alice, id)).id;
    const draft = { to: "", greeting: "Dear Acme team,", body: "I bui", closing: "" };
    await t.mutation(internal.ai.stream, { resumeId: id, run: first, thinking: "Hm", letter: draft });
    await t.mutation(internal.ai.fail, { resumeId: id, run: first, error: "Claude is busy right now." });
    expect(await liveRows(t)).toEqual([]);
    expect(await t.mutation(internal.ai.stream, { resumeId: id, run: first, thinking: "still going" })).toBe(false);
    expect(await liveRows(t)).toEqual([]);

    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    const second = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.stream, { resumeId: id, run: second, letter: draft });
    expect(await alice.query(api.ai.live, { id })).toEqual({ run: second, thinking: "", letter: draft });
  });

  test("deleting the resume mid-run stops the run and leaves nothing behind", async () => {
    const { t, alice } = await aiOn();
    const id = await newResume(alice);
    await alice.mutation(api.ai.tailor, { id });
    const run = (await runOf(alice, id)).id;
    await t.mutation(internal.ai.stream, { resumeId: id, run, thinking: "Hm" });
    await alice.mutation(api.resumes.remove, { id });
    expect(await liveRows(t)).toEqual([]);
    expect(await t.mutation(internal.ai.stream, { resumeId: id, run, thinking: "more" })).toBe(false);
    expect(await liveRows(t)).toEqual([]);
  });
});
