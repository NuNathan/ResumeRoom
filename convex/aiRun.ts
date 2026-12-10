"use node";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { Infer, ObjectType } from "convex/values";
import { ApiError, GoogleGenAI, ThinkingLevel, type GenerateContentConfig, type GenerateContentResponse, type Tool } from "@google/genai";
import * as z from "zod/v4";
import { v } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { env, internalAction, type ActionCtx } from "./_generated/server";
import { chooseCompany, jobRead, jobSource, jobUrl, needsCompany, needsJob, sameCompany, type Target } from "./aiPlan";
import {
  COMPANY_SYSTEM,
  CompanyOutput,
  JOB_SYSTEM,
  JobOutput,
  LETTER_SYSTEM,
  LetterOutput,
  MODELS,
  PICK_SYSTEM,
  PicksOutput,
  UNREADABLE,
  aliases,
  companyPrompt,
  finalJson,
  jobPrompt,
  letterPrompt,
  libraryText,
  liveLetter,
  liveCompact,
  livePicks,
  pagesFor,
  resumeLines,
  pickPrompt,
  type PromptParts,
  resolvePicks,
  resumeText,
  streamedField,
  toCompanyResearch,
  toJobSummary,
} from "./aiPrompt";
import type { AiAgent, AiStep, CompanyResearch, JobSummary, aiCallLog, aiPick, coverLetter } from "./validators";
import { costOf } from "./aiCost";
import { letterFit, resumeFit, type ResumeFit } from "./aiFit";
import { DEFAULT_SIZE, sizeAt } from "../lib/size";
import { withYourLines } from "../lib/pick";
import type { Template } from "../lib/types";
import { TEMPLATES } from "../lib/compose";

/*
 * The agents, and the runs that chain them. Started by the mutations in ai.ts.
 *
 *   job post reader      Gemini Flash-Lite with URL context and Google Search
 *   company researcher   Gemini Flash-Lite with Google Search and URL context
 *   resume picker        Claude Haiku, structured output, streamed
 *   letter writer        Claude Sonnet, structured output, streamed
 *
 * The researcher starts as soon as there's a company to research: straight away if one was
 * typed, or else the moment the reader has written the company down. The reader's answer
 * streams, with the company near the front, so research runs while the rest of the post is
 * still being summarized. If the post turns out to be from a clearly different company than
 * the one being researched, the researcher starts over for it.
 *
 * The Claude agents stream. What they have so far (a summary of their thinking, and the
 * picks or the letter as they come in) goes to the aiLive table every so often, and the page
 * shows it while it waits.
 */

/** An error whose message is written for the person using the app. */
class Shown extends Error {}
/** The run was replaced by a newer one, or the resume deleted: stop quietly. */
class Gone extends Error {}

type Ids = { resumeId: Id<"resumes">; run: string };
const args = { userId: v.id("users"), resumeId: v.id("resumes"), run: v.string() };

/* ---------------------------------------------------------------- Gemini */

function gemini() {
  if (!env.GEMINI_API_KEY) throw new Shown("Reading job posts isn't set up on this server.");
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, httpOptions: { timeout: 120_000 } });
}

const jsonSchema = (s: z.ZodType) => {
  const json = z.toJSONSchema(s) as Record<string, unknown>;
  delete json.$schema;
  // Gemini writes the fields in this order, so the short ones (like the company) come first.
  if (json.properties) json.propertyOrdering = Object.keys(json.properties);
  return json;
};

/** The JSON object in a reply, even if it came wrapped in a code fence or a sentence. */
function jsonIn(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error(`No JSON in the reply: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(start, end + 1));
}

/**
 * Ask Gemini for JSON matching `schema`, with built-in tools. Structured output alongside
 * tools is a preview feature on Gemini 3; if the API turns the combination down, ask for
 * the JSON in the prompt instead. Either way the answer is checked against the schema.
 */
async function geminiJson<S extends z.ZodType>(
  schema: S,
  input: { model: string; system: string; prompt: string; tools: Tool[]; log: { m: Meter; agent: AiAgent } },
  /** If given, the answer streams, and this hears it so far as it grows. */
  onText?: (text: string) => void,
) {
  const ai = gemini();
  const base = { systemInstruction: input.system, tools: input.tools, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
  const ask = async (contents: string, config: GenerateContentConfig, retry?: string) => {
    const clock = input.log.m.start(input.log.agent, "gemini", input.model, retry);
    try {
      if (!onText) {
        const response = await ai.models.generateContent({ model: input.model, contents, config });
        clock.end("ok", geminiUsage(input.model, response, response));
        return { text: response.text ?? "", response };
      }
      const stream = await ai.models.generateContentStream({ model: input.model, contents, config });
      let text = "";
      let response: GenerateContentResponse | undefined;
      // Usage comes on the last piece; search and page metadata on whichever piece has it.
      let grounded: GenerateContentResponse | undefined;
      for await (const chunk of stream) {
        response = chunk;
        if (chunk.candidates?.[0]?.groundingMetadata || chunk.candidates?.[0]?.urlContextMetadata) grounded = chunk;
        const piece = chunk.text;
        if (!piece) continue;
        clock.firstToken();
        text += piece;
        onText(text);
      }
      clock.end("ok", geminiUsage(input.model, response, grounded));
      return { text, response };
    } catch (err) {
      clock.end("error", {}, err);
      throw err;
    }
  };
  let answer;
  try {
    answer = await ask(input.prompt, { ...base, responseMimeType: "application/json", responseJsonSchema: jsonSchema(schema) });
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 400 && input.tools.length)) throw err;
    answer = await ask(
      `${input.prompt}\n\nReply with only a JSON object that matches this JSON Schema, with its fields in the order given:\n${JSON.stringify(jsonSchema(schema))}`,
      base,
      "schema in the prompt, after structured output was refused",
    );
  }
  const parsed = schema.safeParse(jsonIn(answer.text));
  if (!parsed.success) throw new Error(`Gemini's answer didn't match the schema: ${parsed.error.message}`);
  return { data: parsed.data as z.infer<S>, response: answer.response };
}

/**
 * Agent 1: read the job post and summarize it. `onCompany` hears the company the post names
 * as soon as the reader has written it, before the rest of the summary.
 */
async function readPost(t: Target, m: Meter, onCompany?: (name: string) => void) {
  const source = jobSource(t)!;
  const fromLink = !t.posting.trim();
  let told = false;
  const listen =
    onCompany &&
    ((text: string) => {
      if (told || streamedField(text, "found") !== true) return;
      const name = streamedField(text, "company");
      if (typeof name !== "string") return;
      told = true;
      if (name.trim()) onCompany(name.trim());
    });
  const { data } = await geminiJson(
    JobOutput,
    {
      model: MODELS.job,
      system: JOB_SYSTEM,
      prompt: jobPrompt(t),
      tools: fromLink ? [{ urlContext: {} }, { googleSearch: {} }] : [],
      log: { m, agent: "reader" },
    },
    listen,
  );
  const found = data.found && !!data.summary.trim();
  return {
    summary: toJobSummary(data, source, Date.now(), found ? undefined : fromLink ? UNREADABLE : undefined),
    found: found ? { role: data.role, company: data.company } : undefined,
  };
}

/** Agent 2: research the company. */
async function researchCompany(m: Meter, name: string, t: Target, job?: JobSummary): Promise<CompanyResearch> {
  const { data, response } = await geminiJson(CompanyOutput, {
    model: MODELS.company,
    system: COMPANY_SYSTEM,
    prompt: companyPrompt(name, t, job),
    tools: [{ googleSearch: {} }, { urlContext: {} }],
    log: { m, agent: "researcher" },
  });
  const grounded = (response?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []).flatMap((c) =>
    c.web?.uri ? [{ title: c.web.title || c.web.domain || c.web.uri, url: c.web.uri }] : [],
  );
  return toCompanyResearch(data, name, grounded, Date.now());
}

/**
 * Read the job and research the company, as far as they're out of date, and keep what's
 * found. Returns the job as it now stands.
 */
async function prepare(
  ctx: ActionCtx,
  ids: Ids,
  start: { target: Target; jobSummary?: JobSummary; companyResearch?: CompanyResearch },
  p: Progress,
  m: Meter,
) {
  let { target, jobSummary: job, companyResearch: company } = start;
  const readNow = needsJob(target, { jobSummary: job });
  const typed = target.company.trim();
  const researchTyped = !!typed && needsCompany(target, { companyResearch: company });
  if (!readNow && !researchTyped) return { target, job, company };

  // Research for one company at a time, started the moment that company is known.
  let research = null as { name: string; result: Promise<CompanyResearch> } | null;
  const researchFor = (name: string) => {
    if (!name || (research && sameCompany(research.name, name)) || (company && sameCompany(company.name, name))) return;
    const result = researchCompany(m, name, target);
    result.catch(() => {}); // Awaited below if it's still wanted; dropped if not.
    research = { name, result };
    p.start("researching", name);
  };

  if (readNow) {
    p.start("reading");
    if (researchTyped) researchFor(typed);
    // The company the post names, as the rule for a typed company will settle it.
    const read = await readPost(target, m, (found) => researchFor(chooseCompany(target.company, found).company.trim()));
    const now = await ctx.runMutation(internal.ai.saveJob, { ...ids, summary: read.summary, found: read.found });
    if (!now) throw new Gone();
    target = { ...target, ...now };
    job = read.summary;
    p.end("reading");
  } else researchFor(typed);

  // Keep the research if it's for the company the job is now for; otherwise do it for that.
  const want = target.company.trim();
  if (research && sameCompany(research.name, want)) {
    company = await research.result;
    await ctx.runMutation(internal.ai.saveCompany, { ...ids, research: company });
  } else if (want && needsCompany(target, { companyResearch: company })) {
    p.start("researching", want);
    company = await researchCompany(m, want, target, job);
    await ctx.runMutation(internal.ai.saveCompany, { ...ids, research: company });
  }
  p.end("researching");
  return { target, job, company };
}

/* ---------------------------------------------------------------- the run log */

type Call = ObjectType<typeof aiCallLog>;
type Usage = Partial<
  Pick<
    Call,
    | "inputTokens"
    | "outputTokens"
    | "thinkingTokens"
    | "cacheReadTokens"
    | "cacheWriteTokens"
    | "searches"
    | "costUsd"
    | "priced"
    | "servedBy"
    | "fellBack"
    | "urlsRead"
    | "stopReason"
  >
>;

const NO_USAGE = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, searches: 0, costUsd: 0 };

/** Without the fields that are undefined: Convex stores no undefined. */
const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined)) as T;

/**
 * Logs each model call a run makes (convex/aiLog.ts): `start` one when it's sent, `end` it
 * however it ends. Logging never holds up or fails the run.
 */
function meter(ctx: ActionCtx, ids: { userId: Id<"users">; resumeId: Id<"resumes">; run: string }) {
  let chain: Promise<unknown> = Promise.resolve();
  return {
    start(agent: AiAgent, provider: Call["provider"], model: string, retry?: string) {
      const startedAt = Date.now();
      let firstTokenMs: number | undefined;
      let ended = false;
      return {
        /** The first thinking or text arrived. */
        firstToken() {
          firstTokenMs ??= Date.now() - startedAt;
        },
        end(status: Call["status"], usage: Usage = {}, err?: unknown) {
          if (ended) return;
          ended = true;
          const entry: Call = defined({
            ...ids,
            agent,
            provider,
            model,
            retry,
            status,
            error: err === undefined || status === "stopped" ? undefined : (err instanceof Error ? err.message : String(err)).slice(0, 1000),
            startedAt,
            firstTokenMs,
            durationMs: Date.now() - startedAt,
            ...NO_USAGE,
            priced: true,
            ...defined(usage),
          });
          chain = chain.then(() => ctx.runMutation(internal.aiLog.call, entry)).catch((e) => console.error("Couldn't log an AI call", e));
        },
      };
    },
    /** Once every call ended so far is written. */
    settled: () => chain,
  };
}
type Meter = ReturnType<typeof meter>;

type ClaudeCounts = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  /** The cache writes by lifetime. */
  cache_creation?: { ephemeral_1h_input_tokens?: number | null } | null;
};
type ClaudeUsage = ClaudeCounts & {
  output_tokens_details?: { thinking_tokens?: number | null } | null;
  /** One entry per attempt: Sonnet, then any fallback model that took over. Billed per entry. */
  iterations?: ReadonlyArray<ClaudeCounts & { type: string; model?: string | null }> | null;
};

/** What a Claude message used, so far or in all. Each attempt is priced at its own model's rates. */
function claudeUsage(asked: string, m?: { model?: string; usage?: unknown; stop_reason?: string | null }): Usage {
  const u = m?.usage as ClaudeUsage | undefined;
  if (!u) return {};
  const attempts = u.iterations?.filter((i) => i.type === "message" || i.type === "fallback_message");
  const parts = attempts?.length
    ? attempts.map((i) => ({ ...i, model: i.model || asked }))
    : [{ ...u, type: "message", model: m?.model || asked }];
  const usage = { ...NO_USAGE, priced: true };
  for (const part of parts) {
    const t = {
      input: part.input_tokens ?? 0,
      output: part.output_tokens ?? 0,
      cacheRead: part.cache_read_input_tokens ?? 0,
      cacheWrite: part.cache_creation_input_tokens ?? 0,
      cacheWrite1h: part.cache_creation?.ephemeral_1h_input_tokens ?? 0,
    };
    const cost = costOf(part.model, t);
    usage.inputTokens += t.input;
    usage.outputTokens += t.output;
    usage.cacheReadTokens += t.cacheRead;
    usage.cacheWriteTokens += t.cacheWrite;
    usage.costUsd += cost ?? 0;
    if (cost === null) usage.priced = false;
  }
  return {
    ...usage,
    thinkingTokens: u.output_tokens_details?.thinking_tokens ?? 0,
    servedBy: m?.model,
    fellBack: parts.some((p) => p.type === "fallback_message") || undefined,
    stopReason: m?.stop_reason ?? undefined,
  };
}

/**
 * What a Gemini call used. The prompt count includes cached tokens; pages read and search
 * results come back as tool-use prompt tokens. Thinking is billed as output.
 */
function geminiUsage(model: string, last?: GenerateContentResponse, grounded?: GenerateContentResponse): Usage {
  const u = last?.usageMetadata;
  const candidate = grounded?.candidates?.[0];
  const searches = candidate?.groundingMetadata?.webSearchQueries?.length ?? 0;
  const cacheRead = u?.cachedContentTokenCount ?? 0;
  const input = (u?.promptTokenCount ?? 0) - cacheRead + (u?.toolUsePromptTokenCount ?? 0);
  const thinking = u?.thoughtsTokenCount ?? 0;
  const output = (u?.candidatesTokenCount ?? 0) + thinking;
  const cost = costOf(model, { input, output, cacheRead, cacheWrite: 0, searches });
  return {
    inputTokens: input,
    outputTokens: output,
    thinkingTokens: thinking,
    cacheReadTokens: cacheRead,
    searches,
    costUsd: cost ?? 0,
    priced: cost !== null,
    servedBy: last?.modelVersion,
    urlsRead: candidate?.urlContextMetadata?.urlMetadata?.length,
    stopReason: last?.candidates?.[0]?.finishReason,
  };
}

/* ---------------------------------------------------------------- Claude */

function claude() {
  if (!env.ANTHROPIC_API_KEY) throw new Shown("AI isn't set up on this server.");
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
}

/** Both of the SDK's message streams, as far as `follow` needs them. */
type Streamed = { content: ReadonlyArray<{ type: string }>; stop_reason: string | null; model?: string; usage?: unknown };
type ClaudeStream<M extends Streamed> = AsyncIterable<unknown> & {
  readonly currentMessage: M | undefined;
  finalMessage(): Promise<M>;
  abort(): void;
};

/** The thinking summary and the answer's text blocks, so far. */
function parts(m: Streamed) {
  const thinking: string[] = [];
  const texts: string[] = [];
  for (const b of m.content as ReadonlyArray<{ type: string; thinking?: unknown; text?: unknown }>) {
    if (b.type === "thinking" && typeof b.thinking === "string" && b.thinking) thinking.push(b.thinking);
    if (b.type === "text" && typeof b.text === "string") texts.push(b.text);
  }
  return { thinking: thinking.join("\n\n"), texts };
}

/**
 * Follow a Claude stream, passing on its thinking summary and its answer so far as they
 * grow. Returns the finished message and its text blocks.
 */
async function follow<M extends Streamed>(stream: ClaudeStream<M>, onUpdate: (thinking: string, text: string) => void) {
  let last: M | undefined;
  let seen = "";
  try {
    // Each event is already folded into the stream's snapshot; read that instead.
    for await (const event of stream) {
      void event;
      last = stream.currentMessage ?? last;
      if (!last) continue;
      const { thinking, texts } = parts(last);
      const text = texts.join("");
      const size = `${thinking.length}:${text.length}`;
      if (size === seen) continue;
      seen = size;
      onUpdate(thinking, text);
    }
    last = await stream.finalMessage();
  } catch (err) {
    // At the end, the SDK checks each text block against the schema. After a mid-answer
    // fallback the first block is cut off, so that fails though the answer is whole: keep
    // the stream's own copy and let finalJson read it. Anything else is a real failure.
    if (!(err instanceof Anthropic.AnthropicError) || err instanceof Anthropic.APIError || !last?.stop_reason) throw err;
  }
  if (!last) throw new Error("The stream ended before Claude answered.");
  return { message: last, texts: parts(last).texts };
}

type LivePatch = {
  thinking?: string;
  letterThinking?: string;
  picks?: Infer<typeof aiPick>[];
  template?: "compact";
  letter?: Infer<typeof coverLetter>;
};

/** How often what a run has so far is saved. Each save updates every open tab on this resume. */
const LIVE_EVERY = 400;

/**
 * Saves what a run has so far: in order, at most every LIVE_EVERY ms, the latest of each part.
 * Streams register a way to stop with `onGone`; once the run is no longer wanted, they're
 * stopped, so they aren't paid for to the end.
 */
function liveWriter(ctx: ActionCtx, ids: Ids) {
  const stops = new Set<() => void>();
  const onGone = () => stops.forEach((stop) => stop());
  let pending: LivePatch | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = 0;
  let chain: Promise<unknown> = Promise.resolve();
  let gone = false;
  const flush = () => {
    timer = undefined;
    if (!pending) return;
    const patch = pending;
    pending = null;
    last = Date.now();
    chain = chain
      .then(async () => {
        if (gone || (await ctx.runMutation(internal.ai.stream, { ...ids, ...patch }))) return;
        gone = true;
        onGone();
      })
      .catch(() => {});
  };
  return {
    set(patch: LivePatch) {
      pending = { ...pending, ...patch };
      const wait = LIVE_EVERY - (Date.now() - last);
      if (wait <= 0) flush();
      else timer ??= setTimeout(flush, wait);
    },
    /** Call `stop` once the run is no longer wanted (now, if it already isn't). */
    onGone(stop: () => void) {
      if (gone) stop();
      else stops.add(stop);
    },
    /**
     * Forget these parts, unsaved, and wait for saves under way: one stream is done and its
     * result is about to be saved, while another goes on.
     */
    async drop(...keys: (keyof LivePatch)[]) {
      if (pending) for (const k of keys) delete pending[k];
      await chain;
    },
    /** Stop saving and wait for saves under way. What's left unsaved is about to be replaced. */
    async settled() {
      clearTimeout(timer);
      timer = undefined;
      pending = null;
      await chain;
    },
    get gone() {
      return gone;
    },
  };
}

/* ---------------------------------------------------------------- runs */

/** The order steps come in, so the first one under way shows as the run's step. */
const ORDER: AiStep[] = ["reading", "researching", "choosing", "writing"];

/**
 * Reports progress in order, without holding up the work. Two steps can be under way at
 * once: the post is still being read while the company is researched.
 */
function progress(ctx: ActionCtx, ids: Ids) {
  const active = new Set<AiStep>();
  let company: string | undefined;
  let shown = "";
  let chain: Promise<unknown> = Promise.resolve();
  const send = () => {
    const [step, alongside] = ORDER.filter((s) => active.has(s));
    const key = `${step}:${alongside}:${company}`;
    if (!step || key === shown) return;
    shown = key;
    const args = { ...ids, step, ...(alongside && { alongside }), ...(company && { company }) };
    chain = chain.then(() => ctx.runMutation(internal.ai.step, args)).catch(() => {});
  };
  return {
    /** A step starts, alongside any under way. `name` is the company, when researching. */
    start(step: AiStep, name?: string) {
      active.add(step);
      if (name) company = name;
      send();
    },
    end(step: AiStep) {
      active.delete(step);
      send();
    },
    /** The last step, once everything before it is over (or was given up on). */
    only(step: AiStep) {
      active.clear();
      active.add(step);
      send();
    },
    settled: () => chain,
  };
}
type Progress = ReturnType<typeof progress>;

/** What went wrong, in words for the person waiting. */
function explain(err: unknown): string {
  if (err instanceof Shown) return err.message;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
    return "AI isn't set up right on the server: its Claude API key was refused.";
  if (err instanceof Anthropic.BadRequestError && /credit balance/i.test(err.message))
    return "The Claude account this server uses is out of credit. Add credit at platform.claude.com.";
  if (err instanceof Anthropic.RateLimitError) return "Claude is busy right now. Try again in a minute.";
  if (err instanceof Anthropic.APIConnectionError) return "Couldn't reach Claude. Try again in a minute.";
  if (err instanceof Anthropic.InternalServerError) return "Claude had a problem on its side. Try again in a minute.";
  if (err instanceof ApiError) {
    if (err.status === 402)
      return "The Gemini account this server uses is out of credit, so it can't read job posts. Add credit in Google AI Studio, or paste the post's text in the job details.";
    if (err.status === 401 || err.status === 403 || (err.status === 400 && /api key/i.test(err.message))) return "Reading job posts isn't set up right on the server: its Gemini API key was refused.";
    if (err.status === 429) return "Gemini is busy right now. Try again in a minute.";
    if (err.status >= 500) return "Gemini had a problem on its side. Try again in a minute.";
  }
  return "Something went wrong while AI was working. Try again.";
}

async function guard(ctx: ActionCtx, ids: Ids, m: Meter, work: () => Promise<void>) {
  try {
    await work();
  } catch (err) {
    if (!(err instanceof Gone)) {
      console.error(err);
      await ctx.runMutation(internal.ai.fail, { ...ids, error: explain(err) });
    }
  } finally {
    // The log isn't the run: a failure to write it is only reported.
    await m.settled();
    await ctx.runMutation(internal.aiLog.endRun, ids).catch((err) => console.error("Couldn't close the AI run log", err));
  }
}

/**
 * Reading before picking or writing is a help, not a must: if it fails, carry on with what
 * there is, and say what was missed.
 */
async function prepareOrCarryOn(ctx: ActionCtx, ids: Ids, data: Parameters<typeof prepare>[2], p: Progress, m: Meter) {
  try {
    return { ...(await prepare(ctx, ids, data, p, m)), missed: undefined, failure: undefined };
  } catch (err) {
    if (err instanceof Gone) throw err;
    console.error(err);
    return {
      target: data.target,
      job: data.jobSummary,
      company: data.companyResearch,
      missed: `Couldn't read the job post or research the company this time (${explain(err).replace(/\.$/, "")}).`,
      failure: err,
    };
  }
}

export const readJob = internalAction({
  args,
  returns: v.null(),
  handler: async (ctx, { userId, resumeId, run }) => {
    const ids = { resumeId, run };
    const p = progress(ctx, ids);
    const m = meter(ctx, { userId, ...ids });
    await guard(ctx, ids, m, async () => {
      const data = await ctx.runQuery(internal.ai.context, { userId, resumeId, run });
      if (!data) return;
      await prepare(ctx, ids, data, p, m);
      await p.settled();
      await ctx.runMutation(internal.ai.finish, ids);
    });
    return null;
  },
});

/** The job and company as prepared for the Claude agents. */
type Prepared = { target: Target; job?: JobSummary; company?: CompanyResearch };
type Context = NonNullable<FunctionReturnType<typeof internal.ai.context>>;
type Live = ReturnType<typeof liveWriter>;

/*
 * Prompt caching. Claude caches the start of a prompt up to each breakpoint; a request that
 * starts the same way within the cache's lifetime reads that part at a tenth of the price or
 * less (writing it costs a quarter more, or double for the hour-long cache). The prompts put
 * what changes least first: see pickPrompt and letterPrompt. Below 512 tokens, nothing caches.
 */
type Ttl = "5m" | "1h";
const breakpoint = (ttl: Ttl) => ({ type: "ephemeral" as const, ...(ttl === "1h" && { ttl: "1h" as const }) });

/**
 * The parts as text blocks, each but the last ending in a breakpoint with its lifetime. An
 * hour-long breakpoint must come before any 5-minute one.
 */
function cachedParts(parts: PromptParts, ttls: Ttl[]) {
  return parts.map((text, n) => ({ type: "text" as const, text, ...(n < ttls.length && { cache_control: breakpoint(ttls[n]) }) }));
}

/** Haiku chooses what goes on the resume, streaming its thinking and picks. */
async function choose(client: Anthropic, m: Meter, live: Live, data: Context, prep: Prepared, pages: number) {
  const a = aliases(data.items);
  // Haiku plans at the size it's set to; when the page fits itself to its pages, at the
  // style as designed, which fitting can pull in or spread out a little.
  const size = data.autoFit ? DEFAULT_SIZE : (data.size ?? DEFAULT_SIZE);
  const fit = resumeFit(data.template, data.paper, size);
  // Haiku may switch to Compact to fit more, so it gets Compact's figures too.
  const compact = data.template === "compact" ? undefined : resumeFit("compact", data.paper, size);
  const theirs = data.picks.filter((p) => p.by === "you").flatMap((p) => a.of.get(p.itemId) ?? []);
  const lineAlias = new Map([...a.bullets].map(([alias, b]) => [b.id, alias]));
  const theirLines = data.picks.flatMap((p) => (p.by === "ai" ? (p.yours ?? []) : [])).flatMap((b) => lineAlias.get(b) ?? []);
  // Haiku has no server-side refusal fallback, so a refusal is reported as is.
  const stream = client.messages.stream({
    model: MODELS.picks,
    max_tokens: 64_000,
    // A readable summary of its thinking, to show while it works.
    thinking: { type: "adaptive", display: "summarized" },
    output_config: { effort: "high", format: zodOutputFormat(PicksOutput) },
    // The instructions are the same for everyone, so they stay cached while anyone uses AI.
    system: [{ type: "text", text: PICK_SYSTEM, cache_control: breakpoint("1h") }],
    messages: [
      {
        role: "user",
        // The library, for the hour: applying to several jobs reads it again for each. The job
        // and company, for 5 minutes: picking again for the same job reads those too.
        content: cachedParts(pickPrompt({
          ...prep,
          library: libraryText(data.items, a, fit, compact),
          theirs,
          theirLines,
          pages,
          fit,
          style: TEMPLATES[data.template].label,
          compact,
          order: data.order,
        }), ["1h", "5m"]),
      },
    ],
  });
  live.onGone(() => stream.abort());
  const clock = m.start("picker", "anthropic", MODELS.picks);
  let shown = "";
  const { message, texts } = await follow(stream, (thinking, text) => {
    clock.firstToken();
    const picks = livePicks(text, a);
    const key = JSON.stringify(picks);
    // The page shows the picks in Compact as soon as it says it's switching.
    live.set({ thinking, ...(key !== shown && { picks }), ...(compact && liveCompact(text) && { template: "compact" as const }) });
    shown = key;
  }).catch((err) => {
    clock.end(live.gone ? "stopped" : "error", claudeUsage(MODELS.picks, stream.currentMessage), err);
    throw live.gone ? new Gone() : err;
  });
  clock.end(message.stop_reason === "refusal" ? "refused" : "ok", claudeUsage(MODELS.picks, message));
  if (message.stop_reason === "refusal") throw new Shown("Claude wouldn't choose for this job. Try picking by hand.");
  const out = finalJson(PicksOutput, texts);
  if (!out) throw new Error(`No picks came back (stop reason ${message.stop_reason}).`);
  const picks = resolvePicks(out, a);
  let template = compact && out.style === "compact" ? ("compact" as const) : undefined;
  let approach = out.approach;
  if (compact && !template) {
    // Haiku is told to switch when Compact saves a page, but its sums can be off. Check them
    // with the same figures: what prints is its picks and yours.
    const printed = new Map<Id<"items">, Id<"bullets">[] | undefined>(
      data.picks.filter((p) => p.by === "you").map((p) => [p.itemId, p.bullets] as const),
    );
    // The AI's picks, with the lines you added under its earlier ones, as they'll be saved.
    const fresh = new Map(picks.map((p) => [p.itemId, p]));
    const old = new Map(data.picks.filter((p) => p.by === "ai").map((p) => [p.itemId, p]));
    for (const id of new Set([...fresh.keys(), ...old.keys()])) {
      if (printed.has(id)) continue;
      const order = data.items.find((i) => i.id === id)?.bullets?.map((b) => b.id) ?? [];
      const kept = withYourLines(old.get(id), fresh.get(id), order);
      if (kept) printed.set(id, kept.bullets);
    }
    // Fitting can pull a page in a little, so compare both styles at their tightest.
    const tight = (t: Template) => (data.autoFit ? resumeFit(t, data.paper, sizeAt(-1)) : t === "compact" ? compact : fit);
    const pagesIn = (f: ResumeFit) => pagesFor(resumeLines(data.items, printed, f), f);
    const now = pagesIn(tight(data.template));
    const small = pagesIn(tight("compact"));
    if (small < now) {
      template = "compact";
      approach = `${approach} Switched to the Compact style so it fits on ${small === 1 ? "one page" : `${small} pages`}.`.trim();
    }
  } else if (template && !/compact/i.test(approach)) {
    // It's told to say when it switches; if it didn't, say it for it.
    approach = `${approach} Switched to the Compact style to fit more.`.trim();
  }
  return { picks, approach, template };
}

/**
 * Sonnet writes the cover letter, streaming its thinking and the letter. From the resume's
 * picks, or from the whole library when the picks are being chosen at the same time.
 */
async function write(
  client: Anthropic,
  m: Meter,
  live: Live,
  data: Context,
  prep: Prepared,
  notes: string,
  fromLibrary: boolean,
  /** Stops the letter part way: the picks it was being written alongside failed. */
  stop?: AbortSignal,
) {
  const picks = fromLibrary
    ? new Map(data.items.map((i) => [i.id, undefined] as const))
    : new Map(data.picks.map((p) => [p.itemId, p.bullets] as const));
  const stream = client.beta.messages.stream({
    model: MODELS.letter,
    max_tokens: 64_000,
    // If Sonnet declines, the API retries on its default fallback model, on the same
    // stream: the fallback model carries on from where Sonnet stopped.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive", display: "summarized" },
    output_config: { effort: "high", format: betaZodOutputFormat(LetterOutput) },
    // Too short to cache on its own: it's cached with the job, below.
    system: LETTER_SYSTEM,
    messages: [
      {
        role: "user",
        // The job and company, then the resume: rewriting the letter within 5 minutes reads
        // both from the cache.
        content: cachedParts(letterPrompt({
          name: data.name,
          ...prep,
          resume: resumeText(data.items, picks),
          notes,
          current: data.letter?.body,
          fromLibrary,
          // The letter has its own style, which may differ from the resume's.
          fit: letterFit(data.letterTemplate, data.paper),
        }), ["5m", "5m"]),
      },
    ],
  });
  live.onGone(() => stream.abort());
  if (stop?.aborted) stream.abort();
  stop?.addEventListener("abort", () => stream.abort());
  const clock = m.start("writer", "anthropic", MODELS.letter);
  const { message, texts } = await follow(stream, (letterThinking, text) => {
    clock.firstToken();
    const letter = liveLetter(text);
    live.set({ letterThinking, ...(letter && { letter }) });
  }).catch((err) => {
    const stopped = live.gone || !!stop?.aborted;
    clock.end(stopped ? "stopped" : "error", claudeUsage(MODELS.letter, stream.currentMessage), err);
    throw stopped ? new Gone() : err;
  });
  clock.end(message.stop_reason === "refusal" ? "refused" : "ok", claudeUsage(MODELS.letter, message));
  if (message.stop_reason === "refusal") throw new Shown("Claude wouldn't write this letter. Try the template instead.");
  const out = finalJson(LetterOutput, texts);
  if (!out) throw new Error(`No letter came back (stop reason ${message.stop_reason}).`);
  return out;
}

/**
 * Stop when there's nothing to go on but a link that couldn't be read: picking or writing
 * from a job title alone isn't worth paying for. Says why reading failed, if it was an error.
 */
function onlyTheLink(prep: { target: Target; job?: JobSummary }, failure: unknown) {
  if (prep.target.posting.trim() || jobRead(prep.job) || !jobUrl(prep.target.url)) return;
  if (failure) throw failure;
  throw new Shown("Couldn't read the job post at that link. Paste the post's text in the job details and try again.");
}

export const tailor = internalAction({
  args: { ...args, gemini: v.boolean(), letter: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, { userId, resumeId, run, gemini: reading, letter: withLetter = false }) => {
    const ids = { resumeId, run };
    const p = progress(ctx, ids);
    const m = meter(ctx, { userId, ...ids });
    await guard(ctx, ids, m, async () => {
      const data = await ctx.runQuery(internal.ai.context, { userId, resumeId, run });
      if (!data) return;
      const client = claude();
      const { missed, failure, ...prep } = reading
        ? await prepareOrCarryOn(ctx, ids, data, p, m)
        : { target: data.target, job: data.jobSummary, company: data.companyResearch, missed: undefined, failure: undefined };
      onlyTheLink(prep, failure);

      const live = liveWriter(ctx, ids);
      const pages = data.maxPages;
      if (!withLetter) {
        p.only("choosing");
        const { picks, approach, template } = await choose(client, m, live, data, prep, pages);
        await live.settled();
        await p.settled();
        await ctx.runMutation(internal.ai.finishTailor, {
          userId,
          ...ids,
          picks,
          template,
          approach: [approach, missed].filter(Boolean).join(" "),
        });
        return;
      }

      // Both at once. The picks are saved as soon as they're in, so the page can fit them
      // while the letter is still being written.
      p.only("choosing");
      p.start("writing");
      // Without picks the run fails, so the letter stops too: it isn't paid for to the end,
      // and doesn't replace the one there with nothing to undo it.
      const stopWriting = new AbortController();
      const picking = choose(client, m, live, data, prep, pages).then(async (r) => {
        await live.drop("thinking", "picks");
        await ctx.runMutation(internal.ai.savePicks, { userId, ...ids, picks: r.picks, template: r.template });
        p.end("choosing");
        return r;
      });
      picking.catch(() => stopWriting.abort());
      const writing = write(client, m, live, data, prep, "", true, stopWriting.signal);
      const [picked, wrote] = await Promise.allSettled([picking, writing]);
      await live.settled();
      if (live.gone) return;
      if (picked.status === "rejected") throw picked.reason;
      if (wrote.status === "fulfilled") await ctx.runMutation(internal.ai.saveLetter, { ...ids, letter: wrote.value });
      if (wrote.status === "rejected") {
        if (wrote.reason instanceof Gone) return;
        console.error(wrote.reason);
      }
      await p.settled();
      await ctx.runMutation(internal.ai.finish, {
        ...ids,
        note: [picked.value.approach, missed].filter(Boolean).join(" "),
        ...(wrote.status === "rejected" && { letterError: explain(wrote.reason) }),
      });
    });
    return null;
  },
});

export const letter = internalAction({
  args: { ...args, gemini: v.boolean(), notes: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, resumeId, run, gemini: reading, notes }) => {
    const ids = { resumeId, run };
    const p = progress(ctx, ids);
    const m = meter(ctx, { userId, ...ids });
    await guard(ctx, ids, m, async () => {
      const data = await ctx.runQuery(internal.ai.context, { userId, resumeId, run });
      if (!data) return;
      const client = claude();
      const { missed, failure, ...prep } = reading
        ? await prepareOrCarryOn(ctx, ids, data, p, m)
        : { target: data.target, job: data.jobSummary, company: data.companyResearch, missed: undefined, failure: undefined };
      onlyTheLink(prep, failure);

      p.only("writing");
      const live = liveWriter(ctx, ids);
      const letter = await write(client, m, live, data, prep, notes, false);
      await live.settled();
      await p.settled();
      await ctx.runMutation(internal.ai.finishLetter, { ...ids, letter, ...(missed && { note: missed }) });
    });
    return null;
  },
});
