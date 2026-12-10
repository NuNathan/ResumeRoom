"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, FilePlus2, Trash2, Wand2 } from "lucide-react";
import { PLACEHOLDER, blankLetter, starterLetter, wordCount } from "@/lib/letter";
import { plural } from "@/lib/format";
import { errorMessage, startLetter } from "@/lib/store";
import type { AiLive, AiRun, CoverLetter, Resume } from "@/lib/types";
import { useApp } from "./app-shell";
import { PlanNote, showPlans } from "./plans";
import { CompanyNotes, JobNotes, RunSteps, Thinking, Warning } from "./ai-notes";
import { planFor, settledRun, writesLetter } from "@/convex/aiPlan";
import { Button, Field, cx, toast } from "./ui";

/**
 * The cover letter for one application, written next to its job post. Each change saves as
 * you type, like the rest of the resume.
 */
export function CoverLetterEditor({
  resume,
  live,
  onChange,
}: {
  resume: Resume;
  /** What a running AI run has so far. */
  live: AiLive | null;
  onChange: (letter: CoverLetter | null) => void;
}) {
  const state = useApp();
  const letter = resume.letter;
  // Runs that write the letter: on its own, or alongside the resume's picks.
  // A run past its time limit has died; it shows as failed, so it can't hold the tab up.
  const ai = resume.ai && settledRun(resume.ai);
  const run = ai && writesLetter(ai) ? ai : undefined;
  const [starting, setStarting] = useState(false);
  /** The letter before this tab asked AI for one (null for none), for Undo. */
  const [before, setBefore] = useState<CoverLetter | null | undefined>(undefined);
  /** The run this tab has watched, so an old failure doesn't show as news. */
  const [watched, setWatched] = useState<string | null>(null);

  // Follow the run while rendering, as React suggests for state that follows a prop.
  const runKey = run && `${run.id}:${run.status}`;
  const [seenKey, setSeenKey] = useState(runKey);
  if (run && runKey !== seenKey) {
    setSeenKey(runKey);
    if (run.status === "running") {
      setWatched(run.id);
      setStarting(false);
    } else if (seenKey === `${run.id}:running`) {
      setWatched(run.id);
    }
  }

  // Say so once a run this tab watched lands. Not while rendering: the toast belongs to
  // another component, and React won't update one while it renders another.
  const landed = run?.status === "done" && !run.letterError && run.id === watched ? run.id : null;
  const announced = useRef<string | null>(null);
  useEffect(() => {
    if (!landed || announced.current === landed) return;
    announced.current = landed;
    // Undo for a letter asked for here; one written with the picks is undone with them.
    toast(
      "AI wrote your cover letter. Read it through and make it sound like you.",
      before !== undefined ? { label: "Undo", run: () => onChange(before) } : undefined,
    );
  }, [landed, before, onChange]);

  async function write(notes: string) {
    if (starting || run?.status === "running") return;
    setBefore(letter ?? null);
    setStarting(true);
    try {
      const started = await startLetter(resume.id, notes);
      if (started === "plan") {
        setStarting(false);
        showPlans();
      }
      if (started === "off") {
        setStarting(false);
        toast("AI isn't set up on this server, so this starts from the template.");
        if (!letter) onChange(starterLetter(state, resume));
      }
    } catch (e) {
      toast(errorMessage(e, "Couldn't start AI. Check your connection and try again."));
      setStarting(false);
    }
  }

  const working = starting || run?.status === "running";
  const failed =
    run?.id === watched && (run.status === "error" || (run.status === "done" && run.letterError))
      ? (run.status === "error" ? run.error : run.letterError)
      : undefined;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 [overflow-wrap:anywhere]">
      <JobReference resume={resume} />
      {failed && (
        <p role="alert" className="flex items-start gap-2 rounded-control bg-red/10 px-3 py-2 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red" aria-hidden="true" />
          <span>
            <span className="font-semibold">AI couldn&apos;t write the letter.</span> {failed}
          </span>
        </p>
      )}
      {/* What the letter was written without, like a job post that couldn't be read. */}
      {!working && letter && run?.task === "letter" && run.status === "done" && run.note && <Warning text={run.note} />}
      {working ? (
        <Writing resume={resume} run={run?.status === "running" ? run : undefined} live={run?.status === "running" ? live : null} />
      ) : letter ? (
        <LetterForm resume={resume} letter={letter} onChange={onChange} onRewrite={write} />
      ) : (
        <StartLetter resume={resume} onStart={onChange} onWrite={write} />
      )}
    </div>
  );
}

function Writing({ resume, run, live }: { resume: Resume; run?: AiRun; live: AiLive | null }) {
  const company = resume.target.company.trim();
  const draft = live?.letter;
  return (
    <div className="rounded-paper bg-sheet p-6 shadow-paper">
      <h3 className="display-semi flex items-center gap-2 text-xl">
        <span className="swatch" data-by="ai" /> AI is writing your letter
      </h3>
      <div className="mt-4">
        <RunSteps run={run} plan={planFor("letter", resume.target, resume, true)} company={company} itemCount={0} />
      </div>
      {(run?.step === "writing" || run?.alongside === "writing") && <Thinking text={live?.letterThinking} />}
      {draft ? (
        <Draft letter={draft} />
      ) : (
        <p className="mt-4 text-sm text-ink-2">
          It uses the job,{" "}
          {run?.task === "tailor" ? "your library, while AI chooses the resume," : "what this resume picks"} and what AI found out
          about {company || "the company"}. This takes a minute; you can leave this page.
        </p>
      )}
    </div>
  );
}

/** The letter as AI writes it, read-only until it's done. */
function Draft({ letter }: { letter: CoverLetter }) {
  const paragraphs = letter.body.split(/\n\s*\n/);
  return (
    <div aria-label="The letter so far" className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-rule pt-4 text-sm leading-relaxed">
      {letter.greeting && <p>{letter.greeting}</p>}
      {paragraphs.map((p, i) => (
        <p key={i} className={cx("whitespace-pre-line", i === paragraphs.length - 1 && !letter.closing && "writing-caret")}>
          {p}
        </p>
      ))}
      {letter.closing && <p className="writing-caret">{letter.closing}</p>}
    </div>
  );
}

/** "Anything AI should mention?" with the button that starts it. */
function AskAi({ label, onWrite, hint }: { label: string; onWrite: (notes: string) => void; hint: string }) {
  const { account } = useApp();
  const [notes, setNotes] = useState("");
  return (
    <div className="grid gap-3">
      <Field label="Anything to mention?" hint="Optional. A reason you want this job, a story to tell, the tone you want.">
        {(p) => (
          <textarea
            {...p}
            rows={2}
            className="field text-sm"
            placeholder="I've used their app every day for three years."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={() => onWrite(notes)}
          className="inline-flex h-10 items-center gap-2.5 rounded-control bg-ink px-4 text-sm font-semibold text-white hover:bg-[#252e5c] active:translate-y-px"
        >
          <span className="swatch" data-by="ai" />
          {label}
        </button>
        <p className="min-w-0 flex-1 basis-48 text-sm text-ink-2">{hint}</p>
        <PlanNote billing={account.billing} />
      </div>
    </div>
  );
}

function JobReference({ resume }: { resume: Resume }) {
  const [open, setOpen] = useState(false);
  const t = resume.target;
  const posting = t.posting.trim();
  return (
    <section aria-labelledby="letter-job-h" className="rounded-paper bg-sheet shadow-paper">
      <div className="flex items-center gap-3 px-5 pt-4 pb-3">
        <h2 id="letter-job-h" className="min-w-0 flex-1">
          <span className="block text-sm text-ink-2">Cover letter for</span>
          <span className="block truncate font-semibold">{[t.role, t.company].filter(Boolean).join(" at ") || "No job set"}</span>
        </h2>
        {t.url?.trim() && /^https?:\/\//i.test(t.url.trim()) && (
          <a
            href={t.url.trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-control px-2 py-1 text-sm font-semibold text-pen hover:bg-pen-wash"
          >
            Open post
          </a>
        )}
        {posting && (
          <button
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls="letter-posting"
            className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-sm font-semibold text-pen hover:bg-pen-wash"
          >
            {open ? "Hide job post" : "Show job post"}
            <ChevronDown className={cx("size-4 transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>
      {!posting && (
        <p className="border-t border-rule px-5 py-3 text-sm text-ink-2">
          {resume.jobSummary?.summary
            ? "Only a summary of the job post is saved. Paste the full post on the Resume tab to keep it next to your letter."
            : "No job post saved. Paste it, or its link, on the Resume tab to keep it next to your letter."}
        </p>
      )}
      {open && posting && (
        <div
          id="letter-posting"
          tabIndex={0}
          aria-label="Job post"
          className="max-h-72 overflow-y-auto border-t border-rule px-5 py-4 text-sm leading-relaxed whitespace-pre-wrap text-ink-2"
        >
          {posting}
        </div>
      )}
      {resume.jobSummary && <JobNotes job={resume.jobSummary} />}
      {resume.companyResearch && <CompanyNotes company={resume.companyResearch} />}
    </section>
  );
}

function StartLetter({
  resume,
  onStart,
  onWrite,
}: {
  resume: Resume;
  onStart: (letter: CoverLetter) => void;
  onWrite: (notes: string) => void;
}) {
  const state = useApp();
  const others = state.resumes.filter((r) => r.id !== resume.id && r.letter?.body.trim());
  const picked = Object.keys(resume.picks).length > 0;
  return (
    <div className="rounded-paper border-2 border-dashed border-rule-strong p-6">
      <h3 className="display-semi text-xl">No cover letter yet</h3>
      <p className="mt-1.5 text-sm text-ink-2">
        Write one for this job. It stays with this resume, next to the job post, and downloads in the same style.
      </p>
      <div className="mt-5">
        <AskAi
          label="Write it with AI"
          onWrite={onWrite}
          hint={
            picked
              ? "Uses this resume's picks, the job post and what AI found out about the company. Nothing is made up."
              : "Pick what goes on the resume first: the letter draws on it."
          }
        />
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-rule pt-4">
        <span className="mr-1 text-sm text-ink-2">Or write it yourself:</span>
        <Button size="sm" onClick={() => onStart(starterLetter(state, resume))}>
          <Wand2 className="size-4" /> Start from a template
        </Button>
        <Button size="sm" onClick={() => onStart(blankLetter(resume.target))}>
          <FilePlus2 className="size-4" /> Start blank
        </Button>
      </div>
      <p className="mt-3 text-sm text-ink-2">
        The template uses the job and what this resume picks, and leaves [brackets] for what only you can say.
      </p>
      {others.length > 0 && (
        <label className="mt-5 flex flex-wrap items-center gap-2 border-t border-rule pt-4 text-sm">
          <span className="text-ink-2">Or copy the letter from</span>
          <span className="relative">
            <select
              className="h-8 max-w-64 appearance-none truncate rounded-control bg-desk-2 py-1 pr-8 pl-2.5 font-semibold text-ink hover:bg-rule focus-visible:outline-2 focus-visible:outline-pen"
              value=""
              onChange={(e) => {
                const from = others.find((r) => r.id === e.target.value);
                if (from?.letter) onStart({ ...from.letter });
              }}
            >
              <option value="" disabled>
                another application…
              </option>
              {others.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-ink-2" aria-hidden="true" />
          </span>
        </label>
      )}
    </div>
  );
}

function LetterForm({
  resume,
  letter,
  onChange,
  onRewrite,
}: {
  resume: Resume;
  letter: CoverLetter;
  onChange: (letter: CoverLetter | null) => void;
  onRewrite: (notes: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  const set = (patch: Partial<CoverLetter>) => onChange({ ...letter, ...patch });
  const words = wordCount(letter.body);
  const unfilled = PLACEHOLDER.test([letter.to, letter.greeting, letter.body, letter.closing].join("\n"));

  return (
    <form noValidate onSubmit={(e) => e.preventDefault()} className="grid grid-cols-2 gap-x-4 gap-y-5">
      <Field label="To" hint="Who it's for, one line each. Optional." className="col-span-2 sm:col-span-1">
        {(p) => (
          <textarea
            {...p}
            rows={3}
            className="field text-sm"
            placeholder={"Hiring manager's name\nCompany"}
            value={letter.to}
            onChange={(e) => set({ to: e.target.value })}
          />
        )}
      </Field>
      <Field label="Greeting" className="col-span-2 sm:col-span-1">
        {(p) => <input {...p} className="field" value={letter.greeting} onChange={(e) => set({ greeting: e.target.value })} />}
      </Field>
      <Field
        label="Letter"
        hint={`${plural(words, "word")}. Leave a blank line between paragraphs. Most cover letters run 250 to 400 words.`}
        className="col-span-2"
      >
        {(p) => (
          <textarea
            {...p}
            rows={18}
            className="field text-sm leading-relaxed"
            placeholder="Why this job, what you've done that fits it, and what you'd bring."
            value={letter.body}
            onChange={(e) => set({ body: e.target.value })}
          />
        )}
      </Field>
      {unfilled && (
        <p role="status" className="col-span-2 -mt-2 rounded-control bg-hl/40 px-3 py-2 text-sm">
          Some parts are still in [brackets]. Replace them with your own words before you send it.
        </p>
      )}
      <Field label="Closing" hint="Your name prints under it." className="col-span-2 sm:col-span-1">
        {(p) => <input {...p} className="field" value={letter.closing} onChange={(e) => set({ closing: e.target.value })} />}
      </Field>
      <div className="col-span-2 flex flex-wrap items-end gap-2 sm:col-span-1 sm:justify-end">
        <Button variant="ghost" size="sm" onClick={() => setAsking(!asking)} aria-expanded={asking}>
          <span className="swatch" data-by="ai" /> Rewrite with AI
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-red"
          onClick={() => {
            const before = letter;
            onChange(null);
            toast(`Removed the cover letter for “${resume.title}”`, { label: "Undo", run: () => onChange(before) });
          }}
        >
          <Trash2 className="size-4" /> Remove cover letter
        </Button>
      </div>
      {asking && (
        <div className="col-span-2 rounded-paper bg-sheet p-4 shadow-paper">
          <AskAi
            label="Rewrite it"
            onWrite={(notes) => {
              setAsking(false);
              onRewrite(notes);
            }}
            hint="Replaces the letter above, building on it. You can undo it."
          />
        </div>
      )}
    </form>
  );
}
