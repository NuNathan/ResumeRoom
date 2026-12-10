import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { noTarget, resume, twoPeople, type Backend } from "../helpers/convex";

/*
 * The job post reader and the company researcher, run for real against a fake Gemini. The
 * reader's answer streams; the researcher should start as soon as the company is written,
 * not after the whole post is summarized. The fake reader holds back the rest of its answer
 * until it sees the research start (or gives up), and the log records the order.
 */

const fake = vi.hoisted(() => ({
  log: [] as string[],
  /** The reader's answer, in the pieces it streams in. */
  answer: [] as string[],
  /** Called by the fake reader between its first piece and the rest. */
  midway: async () => {},
}));

vi.mock("@google/genai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@google/genai")>();
  class GoogleGenAI {
    models = {
      generateContentStream: async () =>
        (async function* () {
          fake.log.push("reader: company written");
          yield { text: fake.answer[0] };
          await fake.midway();
          fake.log.push("reader: rest written");
          for (const piece of fake.answer.slice(1)) yield { text: piece };
          yield {
            text: "",
            modelVersion: "gemini-3.1-flash-lite-001",
            usageMetadata: { promptTokenCount: 1_000, toolUsePromptTokenCount: 3_000, candidatesTokenCount: 400, thoughtsTokenCount: 200 },
            candidates: [{ urlContextMetadata: { urlMetadata: [{ retrievedUrl: "https://bdo.example/jobs/1" }] } }],
          };
        })(),
      generateContent: async ({ contents }: { contents: string }) => {
        const name = /Research this company: (.+)/.exec(contents)?.[1];
        fake.log.push(`research: ${name}`);
        return {
          text: JSON.stringify({ summary: `${name} does audits.`, values: [], notes: [], sources: [] }),
          usageMetadata: { promptTokenCount: 500, toolUsePromptTokenCount: 2_000, candidatesTokenCount: 300 },
          candidates: [{ groundingMetadata: { webSearchQueries: [`${name} news`, `${name} values`] } }],
        };
      },
    };
  }
  return { ...real, GoogleGenAI };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  fake.log = [];
});

const post = (company: string) => {
  const json = JSON.stringify({
    found: true,
    role: "AI Engineer",
    company,
    location: "Toronto",
    summary: "Build agentic AI for clients.",
    responsibilities: ["Ship agents"],
    requirements: ["Python"],
    niceToHave: [],
    keywords: ["LLM"],
  });
  const cut = json.indexOf('"location"');
  return [json.slice(0, cut), json.slice(cut)];
};

/** Wait until `done()` holds, for up to two seconds. */
async function until(done: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 100 && !(await done()); i++) await new Promise((r) => setTimeout(r, 20));
}

async function startReading(target: typeof noTarget & { url?: string }) {
  vi.stubEnv("GEMINI_API_KEY", "gm-test");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  const { t, alice } = await twoPeople();
  const id = await alice.mutation(api.resumes.create, { title: "New application", target });
  // Started by the mutation; the scheduled copy is held back by fake timers and run here instead.
  vi.useFakeTimers();
  await alice.mutation(api.ai.readJob, { id });
  vi.useRealTimers();
  const r = await resume(alice, id);
  const userId = await t.run(async (ctx) => (await ctx.db.get("resumes", id))!.userId);
  return { t, alice, id, run: r.ai!.id, userId };
}

const aiOf = (t: Backend, id: Id<"resumes">) => t.run(async (ctx) => (await ctx.db.get("resumes", id))!.ai);

describe("reading a job post and researching the company together", () => {
  test("with only a link, research starts as soon as the reader names the company", async () => {
    const { t, alice, id, run, userId } = await startReading({ ...noTarget, url: "https://bdo.example/jobs/1" });
    fake.answer = post("BDO Canada");
    let during: Awaited<ReturnType<typeof aiOf>>;
    fake.midway = async () => {
      await until(() => fake.log.includes("research: BDO Canada"));
      await until(async () => (await aiOf(t, id))?.alongside === "researching");
      during = await aiOf(t, id);
    };
    await t.action(internal.aiRun.readJob, { userId, resumeId: id, run });

    expect(fake.log).toEqual(["reader: company written", "research: BDO Canada", "reader: rest written"]);
    // Both steps showed as under way, with the company named.
    expect(during!).toMatchObject({ step: "reading", alongside: "researching", company: "BDO Canada" });
    const r = await resume(alice, id);
    expect(r.target.company).toBe("BDO Canada");
    expect(r.title).toBe("BDO Canada, AI Engineer");
    expect(r.jobSummary?.summary).toBe("Build agentic AI for clients.");
    expect(r.companyResearch).toMatchObject({ name: "BDO Canada", summary: "BDO Canada does audits." });
    expect(r.ai).toMatchObject({ status: "done" });
    expect(r.ai?.alongside).toBeUndefined();

    // Logged: the reader's pages and the researcher's searches, each priced.
    const [log] = await t.query(internal.aiLog.recent, { resumeId: id });
    expect(log).toMatchObject({ task: "job", status: "done", calls: 2, searches: 2, job: { url: "https://bdo.example/jobs/1", pasted: false } });
    const reader = log.callLog.find((c) => c.agent === "reader")!;
    expect(reader).toMatchObject({ provider: "gemini", servedBy: "gemini-3.1-flash-lite-001", inputTokens: 4_000, outputTokens: 600, thinkingTokens: 200, urlsRead: 1 });
    expect(reader.costUsd).toBeCloseTo(0.001 + 0.0009);
    const researcher = log.callLog.find((c) => c.agent === "researcher")!;
    expect(researcher).toMatchObject({ searches: 2, inputTokens: 2_500, outputTokens: 300 });
    expect(researcher.costUsd).toBeCloseTo(0.000625 + 0.00045 + 0.028);
  });

  test("a typed company is researched from the start, and once only if the post agrees", async () => {
    const { t, alice, id, run, userId } = await startReading({ ...noTarget, company: "BDO", url: "https://bdo.example/jobs/1" });
    fake.answer = post("BDO Canada LLP");
    fake.midway = () => until(() => fake.log.length > 1);
    await t.action(internal.aiRun.readJob, { userId, resumeId: id, run });

    expect(fake.log.filter((l) => l.startsWith("research"))).toEqual(["research: BDO"]);
    expect(fake.log.indexOf("research: BDO")).toBeLessThan(fake.log.indexOf("reader: rest written"));
    const r = await resume(alice, id);
    expect(r.target.company).toBe("BDO");
    expect(r.companyResearch?.name).toBe("BDO");
  });

  test("a post from a clearly different company starts research for it, before the summary's done", async () => {
    const { t, alice, id, run, userId } = await startReading({ ...noTarget, company: "Acme", url: "https://globex.example/jobs/1" });
    fake.answer = post("Globex");
    fake.midway = () => until(() => fake.log.includes("research: Globex"));
    await t.action(internal.aiRun.readJob, { userId, resumeId: id, run });

    expect(fake.log).toEqual(["research: Acme", "reader: company written", "research: Globex", "reader: rest written"]);
    const r = await resume(alice, id);
    expect(r.target.company).toBe("Globex");
    expect(r.companyResearch?.name).toBe("Globex");
    expect(r.jobSummary?.note).toMatch(/from Globex, not Acme/);
  });
});
