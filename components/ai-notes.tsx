"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, ChevronDown, ExternalLink, LoaderCircle } from "lucide-react";
import { plural, stripProtocol } from "@/lib/format";
import type { AiRun, AiStep, CompanyResearch, JobSummary } from "@/lib/types";
import { cx } from "./ui";

/* What AI shows while it works and what it found, on the resume and cover letter tabs. */

/** Steps in order, with the one under way, and optionally a later one running alongside it. */
export function Steps({ steps, current, also = -1 }: { steps: string[]; current: number; also?: number }) {
  return (
    <ol className="grid gap-2 text-sm" aria-live="polite">
      {steps.map((s, i) => (
        <li key={i} className={cx("flex items-center gap-2.5", i > current && i !== also ? "text-ink-3" : "text-ink")}>
          {i < current ? (
            <Check className="size-4 text-pen" aria-label="Done" />
          ) : i === current || i === also ? (
            <LoaderCircle className="size-4 animate-spin" aria-label="Working" />
          ) : (
            <span className="grid size-4 place-items-center">
              <span className="size-1.5 rounded-full bg-rule-strong" />
            </span>
          )}
          {s}
        </li>
      ))}
    </ol>
  );
}

const STEP_LABELS: Record<AiStep, (company: string, items: number) => string> = {
  reading: () => "Reading the job post",
  researching: (company) => `Researching ${company || "the company"}`,
  choosing: (_, items) => `Choosing from ${plural(items, "item")} in your library`,
  writing: () => "Writing your letter",
};

/**
 * A run's steps, as planned, with the one it's on and any running alongside it. Before the
 * first report, the first step. The company is the one being researched, once it's known.
 */
export function RunSteps({ run, plan, company, itemCount }: { run?: AiRun; plan: AiStep[]; company: string; itemCount: number }) {
  const steps = run?.plan ?? plan;
  const at = run ? Math.max(0, steps.indexOf(run.step)) : 0;
  const also = run?.alongside ? steps.indexOf(run.alongside) : -1;
  const name = run?.company?.trim() || company.trim();
  return <Steps steps={steps.map((s) => STEP_LABELS[s](name, itemCount))} current={at} also={also} />;
}

/** `**bold**` in the thinking summary, as bold; the rest as it is. */
function boldParts(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 ? (
      <strong key={i} className="font-semibold text-ink">
        {part}
      </strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/**
 * What AI is thinking as it works: the latest of its thinking summary, kept scrolled to the
 * end. It's a summary Claude writes of its reasoning, not the reasoning itself.
 */
export function Thinking({ text, children }: { text?: string; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text]);
  const paragraphs = (text ?? "").trim().split(/\n{2,}/).filter(Boolean);
  if (!paragraphs.length && !children) return null;
  return (
    <div className="mt-4 border-t border-rule pt-3">
      <p className="flex items-center gap-2 text-xs font-semibold text-ink-3">
        <span className="swatch" data-by="ai" /> Its thinking so far
        {children && <span className="ml-auto font-normal text-ink-2">{children}</span>}
      </p>
      {paragraphs.length > 0 && (
        <div
          ref={box}
          tabIndex={0}
          aria-label="What AI is thinking"
          className="mt-1.5 grid max-h-36 gap-2 overflow-y-auto pt-2 text-sm leading-relaxed text-ink-2 [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem)] [scrollbar-width:none]"
        >
          {paragraphs.map((p, i) => (
            <p key={i} className="thinking-in">
              {boldParts(p)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export function Warning({ text }: { text: string }) {
  return (
    <p role="status" className="mt-3 flex items-start gap-2 rounded-control bg-hl/40 px-3 py-2 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {text}
    </p>
  );
}

/** A section folded away under a panel. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0 border-t border-rule">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-5 py-3 text-left text-sm font-semibold text-pen hover:bg-pen-wash/50"
      >
        <span className="swatch" data-by="ai" />
        <span className="flex-1">{title}</span>
        <ChevronDown className={cx("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {/* One column that can't grow past the panel, and long words or links break anywhere. */}
      {open && <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-5 pb-5 text-sm [overflow-wrap:anywhere]">{children}</div>}
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-2">
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

/** The job post agent's summary. */
export function JobNotes({ job }: { job: JobSummary }) {
  if (!job.summary) return null;
  return (
    <Fold title="Job summary">
      <p className="leading-relaxed">
        {job.summary}
        {job.location && <span className="text-ink-2"> {job.location}.</span>}
      </p>
      <List title="What you'd do" items={job.responsibilities} />
      <List title="What they ask for" items={job.requirements} />
      <List title="Nice to have" items={job.niceToHave} />
      {job.keywords.length > 0 && (
        <p className="text-ink-2">
          <span className="font-semibold text-ink">Keywords:</span> {job.keywords.join(", ")}
        </p>
      )}
    </Fold>
  );
}

/** The company research agent's findings. */
export function CompanyNotes({ company }: { company: CompanyResearch }) {
  return (
    <Fold title={`About ${company.name}`}>
      {company.summary && <p className="leading-relaxed">{company.summary}</p>}
      <List title="Mission and values" items={company.values} />
      <List title="Worth knowing" items={company.notes} />
      {company.sources.length > 0 && (
        <div>
          <h3 className="font-semibold">Sources</h3>
          <ul className="mt-1 space-y-0.5">
            {company.sources.map((src) => (
              <li key={src.url}>
                {/* Wraps rather than truncating: a one-line title still counts at its full width. */}
                <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-pen underline-offset-4 hover:underline">
                  {src.title || stripProtocol(src.url)}
                  <ExternalLink className="ml-1 inline size-3.5 align-[-0.15em]" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-ink-3">AI can get things wrong. Check anything you&apos;ll repeat in your letter or an interview.</p>
    </Fold>
  );
}
