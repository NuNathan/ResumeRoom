"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronDown, Download, LoaderCircle, RotateCcw } from "lucide-react";
import { compose, PAPER, TEMPLATES } from "@/lib/compose";
import { downloadLetterPdf, downloadResumePdf, pdfFilename } from "@/lib/download";
import { blankLetter, composeLetter } from "@/lib/letter";
import { formatMonth, formatRange, plural } from "@/lib/format";
import { KINDS, SECTION_ORDER, hasBullets, itemTitle, mergeOrder, sectionOrder } from "@/lib/kinds";
import { pickForJob, trimOnce, type PickResult } from "@/lib/pick";
import { errorMessage, setPicks, updateResume, type ResumePatch } from "@/lib/store";
import type { Item, ItemKind, ItemOf, Paper, Pick, Resume, SectionKind, Template } from "@/lib/types";
import { useApp } from "./app-shell";
import { ScaledSheet, type Fill } from "./resume-sheet";
import { SortableSections, type SectionBlock } from "./sortable-sections";
import { CoverLetterEditor } from "./cover-letter";
import { Button, cx, toast } from "./ui";

export function ComposerRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { resumes } = useApp();
  const resume = resumes.find((r) => r.id === id);
  if (!resume)
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <h1 className="display-semi text-2xl">This resume doesn&apos;t exist</h1>
        <p className="mt-2 text-ink-2">It may have been deleted. Your library is untouched.</p>
        <Link href="/resumes" className="mt-6 inline-block font-semibold text-pen underline-offset-4 hover:underline">
          Back to resumes
        </Link>
      </div>
    );
  return <Composer resume={resume} />;
}

type Tab = "resume" | "letter";

type AiState =
  | { status: "idle" }
  | { status: "running"; step: number }
  | { status: "done"; result: PickResult; before: Resume["picks"] };

const AI_STEPS = ["Reading the job post", "Scoring your library", "Fitting it on one page"];

/** Picked from like sections, but printed in the header, so they can't move. */
const HEADER_KINDS = ["summary", "link"] as const;

function Composer({ resume }: { resume: Resume }) {
  const state = useApp();
  const { items } = state;
  const router = useRouter();
  const search = useSearchParams();
  const [fill, setFill] = useState<Fill>({ pages: 1, fill: 0 });
  const [tab, setTab] = useState<Tab>(search.get("tab") === "letter" ? "letter" : "resume");
  const [letterFill, setLetterFill] = useState<Fill>({ pages: 1, fill: 0 });
  const [ai, setAi] = useState<AiState>({ status: "idle" });
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [mobileView, setMobileView] = useState<"pick" | "preview">("pick");
  const [downloading, setDownloading] = useState(false);
  const [jobOpen, setJobOpen] = useState(!resume.target.posting || Object.keys(resume.picks).length === 0);

  /** The section order while one is being dragged, so the preview follows along. */
  const [draftOrder, setDraftOrder] = useState<SectionKind[] | null>(null);
  const order = draftOrder ?? sectionOrder(resume);
  const doc = useMemo(() => compose(state, { ...resume, sections: order }), [state, resume, order]);
  // Before a letter's started, preview the blank one it would start as.
  const letterDoc = useMemo(
    () => composeLetter(state, { ...resume, letter: resume.letter ?? blankLetter(resume.target) }),
    [state, resume],
  );
  const onLetter = tab === "letter";
  const switchTab = (next: Tab) => {
    setTab(next);
    router.replace(`/resumes/${resume.id}${next === "letter" ? "?tab=letter" : ""}`, { scroll: false });
  };
  const picks = resume.picks;
  const pickedCount = Object.keys(picks).length;
  /** Writes apply instantly (optimistic) and sync in the background; say so if one fails. */
  const report = (p: Promise<unknown>) =>
    void p.catch((e) => toast(errorMessage(e, "Couldn't save that change. Check your connection.")));
  const set = (patch: ResumePatch) => report(updateResume(resume.id, patch));
  const setPicksWith = (fn: (picks: Resume["picks"]) => Resume["picks"]) =>
    report(setPicks(resume.id, fn(latest.current.resume.picks)));

  /* ---------- AI ---------- */
  const fillRef = useRef(fill);
  const [fitting, setFitting] = useState(false);
  // Steps advance from state, so React's double-mount in dev and hidden routes can't strand a run.
  const latest = useRef({ resume, items });
  useEffect(() => {
    latest.current = { resume, items };
  });

  useEffect(() => {
    if (ai.status !== "running") return;
    const t = setTimeout(() => {
      if (ai.step < AI_STEPS.length - 1) return setAi({ status: "running", step: ai.step + 1 });
      const { resume: r0, items: all } = latest.current;
      const before = r0.picks;
      const result = pickForJob(all, r0.target.posting, r0.target.role);
      // Keep anything you picked yourself; replace earlier AI picks.
      const yours = Object.fromEntries(Object.entries(before).filter(([, p]) => p.by === "you"));
      void setPicks(r0.id, { ...result.picks, ...yours }).catch((e) => toast(errorMessage(e, "Couldn't save the AI picks.")));
      setAi({ status: "done", result, before });
      setFitting(true);
    }, 750);
    return () => clearTimeout(t);
  }, [ai]);

  // The estimate is rough, so after AI picks, trim against the real page until it fits.
  useEffect(() => {
    if (!fitting) return;
    const t = setTimeout(() => {
      const { resume: r, items: all } = latest.current;
      if (fillRef.current.fill <= 1.001) return setFitting(false);
      const next = trimOnce(all, r.picks, r.target.posting, r.target.role);
      if (!next) return setFitting(false);
      void setPicks(r.id, next).catch(() => setFitting(false));
    }, 140);
    return () => clearTimeout(t);
  }, [fitting, resume.picks]);

  const runAi = () => setAi({ status: "running", step: 0 });

  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || search.get("pick") !== "ai") return;
    autoRan.current = true;
    router.replace(`/resumes/${resume.id}`, { scroll: false });
    setAi({ status: "running", step: 0 });
  }, [search, router, resume.id]);

  /* ---------- picking ---------- */
  function toggle(item: Item) {
    setPicksWith((picks) => {
      const next = { ...picks };
      if (next[item.id]) delete next[item.id];
      else {
        if (item.kind === "summary")
          for (const i of items) if (i.kind === "summary") delete next[i.id];
        next[item.id] = { by: "you" };
      }
      return next;
    });
  }

  function toggleBullet(item: Item, bulletId: string) {
    if (!hasBullets(item)) return;
    setPicksWith((picks) => {
      const p = picks[item.id];
      if (!p) return picks;
      const current = p.bullets ?? item.bullets.map((b) => b.id);
      const nextIds = current.includes(bulletId) ? current.filter((x) => x !== bulletId) : [...current, bulletId];
      const ordered = item.bullets.map((b) => b.id).filter((x) => nextIds.includes(x));
      const pick: Pick = { ...p, bullets: ordered.length === item.bullets.length ? undefined : ordered };
      return { ...picks, [item.id]: pick };
    });
  }

  async function download() {
    setDownloading(true);
    try {
      const name = pdfFilename(state.profile.name, onLetter ? `${resume.title} cover letter` : resume.title);
      if (onLetter) await downloadLetterPdf(letterDoc, resume.template, resume.paper, name);
      else await downloadResumePdf(doc, resume.template, resume.paper, name);
      toast(`Downloaded ${name}`);
    } catch (e) {
      console.error(e);
      toast("Couldn't build the PDF. Check your connection and try again.");
    } finally {
      setDownloading(false);
    }
  }

  /** One section of the list on the left, or null when there's nothing in it to show. */
  function sectionBlock<K extends ItemKind>(k: K): SectionBlock<K> | null {
    const list = items.filter((i) => i.kind === k && (!onlyPicked || picks[i.id]));
    if (!list.length) return null;
    const total = items.filter((i) => i.kind === k);
    const n = total.filter((i) => picks[i.id]).length;
    return {
      key: k,
      title: KINDS[k].label,
      count: `${n} of ${total.length}`,
      aside: k === "summary" ? "Pick one, prints at the top" : k === "link" ? "Print at the top" : undefined,
      content:
        k === "skill" ? (
          <SkillPicker skills={list as ItemOf<"skill">[]} picks={picks} onToggle={toggle} />
        ) : (
          <ul className="divide-y divide-rule">
            {list.map((item) => (
              <PickRow key={item.id} item={item} pick={picks[item.id]} onToggle={toggle} onToggleBullet={toggleBullet} />
            ))}
          </ul>
        ),
    };
  }

  const shownFill = onLetter ? letterFill : fill;
  const over = shownFill.fill > 1.001;

  return (
    <div className="mx-auto max-w-[90rem] px-4 sm:px-6">
      {/* Bar */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-rule py-4">
        <Link
          href="/resumes"
          className="inline-flex items-center gap-1.5 rounded-control text-sm font-semibold text-ink-2 hover:text-ink"
        >
          <ArrowLeft className="size-4" /> Resumes
        </Link>
        <label htmlFor="resume-title" className="sr-only">
          Resume name
        </label>
        <input
          id="resume-title"
          value={resume.title}
          onChange={(e) => set({ title: e.target.value })}
          className="display-semi min-w-0 flex-1 rounded-control border border-transparent bg-transparent px-2 py-1 text-xl hover:border-rule-strong focus-visible:border-pen focus-visible:bg-sheet focus-visible:outline-none"
        />
        <div className="flex items-center gap-5 max-md:w-full max-md:justify-between">
          <FillMeter fill={shownFill} />
          <Button
            variant="primary"
            onClick={download}
            disabled={downloading || (onLetter ? !resume.letter?.body.trim() : pickedCount === 0)}
          >
            {downloading ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}
            {downloading ? (
              "Building PDF…"
            ) : (
              <>
                <span className="max-sm:hidden">Download</span> {onLetter ? "letter" : "PDF"}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Resume or cover letter */}
      <div role="tablist" aria-label="Application" className="flex gap-1 border-b border-rule">
        {(["resume", "letter"] as const).map((t) => (
          <button
            key={t}
            id={`tab-${t}`}
            role="tab"
            aria-selected={tab === t}
            aria-controls="application-panel"
            onClick={() => switchTab(t)}
            className={cx(
              "-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors",
              tab === t ? "border-ink text-ink" : "border-transparent text-ink-2 hover:text-ink",
            )}
          >
            {t === "resume" ? "Resume" : "Cover letter"}
            {t === "letter" && resume.letter && <span className="size-1.5 rounded-full bg-pen" aria-label="(started)" />}
          </button>
        ))}
      </div>

      {/* Mobile switch */}
      <div role="tablist" aria-label="View" className="mt-4 grid grid-cols-2 rounded-control bg-desk-2 p-1 text-sm lg:hidden">
        {(["pick", "preview"] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={mobileView === v}
            onClick={() => setMobileView(v)}
            className={cx("rounded-[4px] py-2 font-semibold", mobileView === v ? "bg-sheet shadow-sm" : "text-ink-2")}
          >
            {v === "preview" ? "Preview" : onLetter ? "Write" : `Choose (${pickedCount})`}
          </button>
        ))}
      </div>

      <div
        id="application-panel"
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="relative grid gap-10 pt-6 pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,34rem)_minmax(0,1fr)] xl:gap-14"
      >
        {/* ---------------- Left: choose, or write the letter ---------------- */}
        <div className={cx("min-w-0", mobileView !== "pick" && "hidden lg:block")}>
          {onLetter ? (
            <CoverLetterEditor resume={resume} onChange={(letter) => set({ letter })} />
          ) : (
          <>
          <JobPanel
            resume={resume}
            itemCount={items.length}
            aiCount={Object.values(picks).filter((p) => p.by === "ai").length}
            fitting={fitting}
            open={jobOpen}
            setOpen={setJobOpen}
            onChange={(target) => set({ target })}
            ai={ai}
            onRun={runAi}
            onUndo={() => {
              if (ai.status !== "done") return;
              setPicksWith(() => ai.before);
              setAi({ status: "idle" });
              toast("Undid AI picks");
            }}
          />

          <div className="sticky top-15 z-10 -mx-1 mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 bg-desk/95 px-1 py-3 backdrop-blur">
            <h2 className="display-semi mr-auto text-xl">On this resume</h2>
            <span className="flex items-center gap-1.5 text-sm text-ink-2">
              <span className="swatch" /> You
            </span>
            <span className="flex items-center gap-1.5 text-sm text-ink-2">
              <span className="swatch" data-by="ai" /> AI
            </span>
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" className="size-4 accent-pen" checked={onlyPicked} onChange={(e) => setOnlyPicked(e.target.checked)} />
              Only picked
            </label>
          </div>
          <p className="text-sm text-ink-2">
            {pickedCount === 0
              ? "Nothing picked yet. Click anything below to highlight it onto the page."
              : `${pickedCount} of ${plural(items.length, "item")} picked. Click to add or remove; pick single lines under each job.`}
            {pickedCount > 0 && (
              <>
                {" "}
                <button
                  className="font-semibold text-pen underline-offset-4 hover:underline"
                  onClick={() => {
                    const before = resume.picks;
                    setPicksWith(() => ({}));
                    toast("Cleared the page", { label: "Undo", run: () => setPicksWith(() => before) });
                  }}
                >
                  Clear all
                </button>
              </>
            )}
          </p>

          {items.length === 0 && (
            <div className="mt-6 rounded-paper border-2 border-dashed border-rule-strong p-6 text-center">
              <p className="font-semibold">Your library is empty</p>
              <p className="mt-1 text-sm text-ink-2">Add jobs, projects and skills first, then come back to pick.</p>
              <Link href="/library" className="mt-3 inline-block text-sm font-semibold text-pen underline-offset-4 hover:underline">
                Go to your library
              </Link>
            </div>
          )}

          <div className="mt-6">
            <SortableSections
              pinned={HEADER_KINDS.flatMap((k) => sectionBlock(k) ?? [])}
              sections={order.flatMap((k) => sectionBlock(k) ?? [])}
              onPreview={(shown) => setDraftOrder(shown && mergeOrder(sectionOrder(resume), shown))}
              onMove={(shown) => set({ sections: mergeOrder(sectionOrder(resume), shown) })}
              toolbar={
                order.join() !== SECTION_ORDER.join() && (
                  <button
                    type="button"
                    className="font-semibold text-pen underline-offset-4 hover:underline"
                    onClick={() => {
                      const before = resume.sections;
                      set({ sections: SECTION_ORDER });
                      toast("Sections back in the default order", { label: "Undo", run: () => set({ sections: before ?? SECTION_ORDER }) });
                    }}
                  >
                    Default order
                  </button>
                )
              }
            />
          </div>
          </>
          )}
        </div>

        {/* ---------------- Right: preview ---------------- */}
        <div
          className={cx(
            "min-w-0",
            mobileView !== "preview" && "max-lg:pointer-events-none max-lg:invisible max-lg:absolute max-lg:inset-x-4 max-lg:h-0 max-lg:overflow-hidden",
          )}
        >
          <div className="lg:sticky lg:top-20">
            <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <Segmented
                label="Style"
                value={resume.template}
                options={(Object.keys(TEMPLATES) as Template[]).map((t) => ({ value: t, label: TEMPLATES[t].label }))}
                onChange={(template) => set({ template })}
              />
              <Segmented
                label="Paper"
                value={resume.paper}
                options={(Object.keys(PAPER) as Paper[]).map((p) => ({ value: p, label: PAPER[p].label }))}
                onChange={(paper) => set({ paper })}
              />
            </div>
            <div className="max-h-[calc(100dvh-9.5rem)] overflow-y-auto overscroll-contain rounded-paper pb-2 [scrollbar-width:thin] max-lg:max-h-none">
              {onLetter ? (
                <ScaledSheet letter={letterDoc} template={resume.template} paper={resume.paper} onMeasure={setLetterFill} />
              ) : (
                <ScaledSheet
                  doc={doc}
                  template={resume.template}
                  paper={resume.paper}
                  onMeasure={(f) => {
                    fillRef.current = f;
                    setFill(f);
                  }}
                />
              )}
            </div>
            {over && (
              <p className="mt-3 text-sm text-red">
                {onLetter
                  ? "This runs onto a second page. Most cover letters fit on one: try cutting a paragraph."
                  : "This runs onto a second page. Remove a few lines, or switch to the Compact style."}
              </p>
            )}
            {onLetter && <p className="mt-3 text-sm text-ink-2">Style and paper match the resume. The date is the day you download it.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Fill meter */

function FillMeter({ fill }: { fill: Fill }) {
  const pct = Math.round(fill.fill * 100);
  const over = fill.fill > 1.001;
  const label = over ? `Runs onto page ${fill.pages}` : pct === 0 ? "Empty page" : `${pct}% of one page`;
  return (
    <div className="flex items-center gap-2.5" title="How much of one page your picks fill">
      <div
        role="meter"
        aria-label="Page fill"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, pct)}
        aria-valuetext={label}
        className="relative h-2 w-16 overflow-hidden rounded-full bg-desk-2 sm:w-28"
      >
        <div
          className={cx("absolute inset-y-0 left-0 rounded-full transition-[width,background-color] duration-300", over ? "bg-red" : "bg-ink")}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      <span className={cx("text-sm font-semibold tnum whitespace-nowrap", over ? "text-red" : "text-ink-2")}>{label}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- Job + AI */

function JobPanel({
  resume,
  open,
  setOpen,
  onChange,
  ai,
  onRun,
  onUndo,
  itemCount,
  aiCount,
  fitting,
}: {
  itemCount: number;
  aiCount: number;
  fitting: boolean;
  resume: Resume;
  open: boolean;
  setOpen: (o: boolean) => void;
  onChange: (t: Resume["target"]) => void;
  ai: AiState;
  onRun: () => void;
  onUndo: () => void;
}) {
  const t = resume.target;
  const running = ai.status === "running";
  return (
    <section aria-labelledby="job-h" className="rounded-paper bg-sheet shadow-paper">
      <div className="flex items-center gap-3 px-5 pt-4 pb-3">
        <h2 id="job-h" className="min-w-0 flex-1">
          <span className="block text-sm text-ink-2">Applying for</span>
          <span className="block truncate font-semibold">
            {[t.role, t.company].filter(Boolean).join(" at ") || "No job set"}
          </span>
        </h2>
        <button
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="job-fields"
          className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-sm font-semibold text-pen hover:bg-pen-wash"
        >
          {open ? "Hide job post" : "Edit job post"}
          <ChevronDown className={cx("size-4 transition-transform", open && "rotate-180")} />
        </button>
      </div>

      {open && (
        <div id="job-fields" className="grid grid-cols-2 gap-3 border-t border-rule px-5 py-4">
          <label className="col-span-2 sm:col-span-1">
            <span className="mb-1 block text-sm font-semibold">Job title</span>
            <input className="field" value={t.role} onChange={(e) => onChange({ ...t, role: e.target.value })} />
          </label>
          <label className="col-span-2 sm:col-span-1">
            <span className="mb-1 block text-sm font-semibold">Company</span>
            <input className="field" value={t.company} onChange={(e) => onChange({ ...t, company: e.target.value })} />
          </label>
          <label className="col-span-2">
            <span className="mb-1 block text-sm font-semibold">Job post</span>
            <textarea
              rows={7}
              className="field text-sm leading-relaxed"
              placeholder="Paste the job description so AI can match your library to it"
              value={t.posting}
              onChange={(e) => onChange({ ...t, posting: e.target.value })}
            />
          </label>
        </div>
      )}

      <div className="border-t border-rule bg-desk/40 px-5 py-4 rounded-b-paper">
        {ai.status === "running" ? (
          <ol className="grid gap-2 text-sm" aria-live="polite">
            {AI_STEPS.map((s, i) => (
              <li key={s} className={cx("flex items-center gap-2.5", i > ai.step ? "text-ink-3" : "text-ink")}>
                {i < ai.step ? (
                  <Check className="size-4 text-pen" aria-label="Done" />
                ) : i === ai.step ? (
                  <LoaderCircle className="size-4 animate-spin" aria-label="Working" />
                ) : (
                  <span className="grid size-4 place-items-center">
                    <span className="size-1.5 rounded-full bg-rule-strong" />
                  </span>
                )}
                {i === 1 ? `Scoring ${plural(itemCount, "item")} in your library` : s}
              </li>
            ))}
          </ol>
        ) : ai.status === "done" ? (
          <div aria-live="polite">
            <p className="text-sm">
              <span className="font-semibold">
                {fitting ? "Fitting it on one page…" : `AI picked ${plural(aiCount, "item")}.`}
              </span>{" "}
              {ai.result.matched.length > 0
                ? `${ai.result.matching} of them mention what the job asks for: ${ai.result.matched.slice(0, 6).join(", ")}${ai.result.matched.length > 6 ? ", and more" : ""}.`
                : "The job post didn't name skills from your library, so it chose your most recent work."}{" "}
              Your own picks were kept.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={onRun}>
                <span className="swatch" data-by="ai" /> Pick again
              </Button>
              <Button size="sm" variant="ghost" onClick={onUndo}>
                <RotateCcw className="size-3.5" /> Undo
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              onClick={onRun}
              disabled={running}
              className="inline-flex h-10 items-center gap-2.5 rounded-control bg-ink px-4 text-sm font-semibold text-white hover:bg-[#252e5c] active:translate-y-px"
            >
              <span className="swatch" data-by="ai" />
              Let AI choose
            </button>
            <p className="min-w-0 flex-1 basis-48 text-sm text-ink-2">
              {t.posting.trim()
                ? "Highlights what matches the job post and fits it on one page. Your own picks stay."
                : "Paste the job post first for the best picks. Without it, AI picks your most recent work."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Rows */

function Box({ on, by }: { on: boolean; by?: "you" | "ai" }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-[4px] border-[1.5px] transition-colors",
        on ? "border-ink bg-ink text-white" : "border-rule-strong bg-sheet",
      )}
    >
      {on && <Check className="size-3" strokeWidth={3} />}
      <span className="sr-only">{by}</span>
    </span>
  );
}

function rowMeta(item: Item): { title: string; sub?: string; date?: string } {
  switch (item.kind) {
    case "experience":
    case "volunteering":
      return { title: item.role, sub: item.org, date: formatRange(item.start, item.end) };
    case "project":
      return { title: item.name, sub: item.subtitle, date: formatRange(item.start, item.end) };
    case "education":
      return { title: item.degree, sub: item.school, date: formatRange(item.start, item.end) };
    case "certification":
      return { title: item.name, sub: item.issuer, date: formatMonth(item.date) };
    case "achievement":
      return { title: item.title, sub: item.issuer, date: formatMonth(item.date) };
    case "summary":
      return { title: item.label, sub: item.text };
    case "link":
      return { title: item.label, sub: item.url.replace(/^https?:\/\//, "") };
    default:
      return { title: itemTitle(item) };
  }
}

function PickRow({
  item,
  pick,
  onToggle,
  onToggleBullet,
}: {
  item: Item;
  pick?: Pick;
  onToggle: (i: Item) => void;
  onToggleBullet: (i: Item, b: string) => void;
}) {
  const on = !!pick;
  const { title, sub, date } = rowMeta(item);
  const bullets = hasBullets(item) ? item.bullets : [];
  const chosen = pick?.bullets;
  const chosenCount = on ? (chosen ? chosen.length : bullets.length) : 0;

  return (
    <li className="py-2.5">
      <button
        aria-pressed={on}
        onClick={() => onToggle(item)}
        className="group flex w-full items-start gap-3 rounded-control px-1 py-1 text-left hover:bg-ink/[0.035]"
      >
        <Box on={on} by={pick?.by} />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">
            <span className="hl" data-on={on} data-by={pick?.by}>
              {title}
            </span>
          </span>
          {sub && (
            <span className={cx("block text-sm text-ink-2", item.kind === "summary" && "mt-0.5 line-clamp-2")}>{sub}</span>
          )}
        </span>
        {date && <span className="shrink-0 pt-0.5 text-xs text-ink-3 tnum">{date}</span>}
      </button>

      {on && pick?.reason && (
        <p className="mt-0.5 ml-8.5 text-xs text-ink-2">
          <span className="font-semibold">AI:</span> {pick.reason}
        </p>
      )}

      {on && bullets.length > 0 && (
        <ul className="mt-1.5 ml-7 grid gap-0.5" aria-label={`Lines for ${title}, ${chosenCount} of ${bullets.length} picked`}>
          {bullets.map((b) => {
            const bOn = !chosen || chosen.includes(b.id);
            return (
              <li key={b.id}>
                <button
                  aria-pressed={bOn}
                  onClick={() => onToggleBullet(item, b.id)}
                  className="flex w-full items-start gap-2.5 rounded-control px-1.5 py-1 text-left text-sm leading-snug hover:bg-ink/[0.035]"
                >
                  <span
                    aria-hidden="true"
                    className={cx(
                      "mt-[3px] grid size-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px]",
                      bOn ? "border-ink-2 bg-ink-2 text-white" : "border-rule-strong",
                    )}
                  >
                    {bOn && <Check className="size-2.5" strokeWidth={3.5} />}
                  </span>
                  <span className={bOn ? "text-ink" : "text-ink-3 line-through decoration-rule-strong"}>
                    <span className="hl" data-on={bOn} data-by={pick?.by}>
                      {b.text}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!on && bullets.length > 0 && <p className="ml-8.5 text-xs text-ink-3">{plural(bullets.length, "line")}</p>}
    </li>
  );
}

function SkillPicker({
  skills,
  picks,
  onToggle,
}: {
  skills: ItemOf<"skill">[];
  picks: Resume["picks"];
  onToggle: (i: Item) => void;
}) {
  const groups = [...new Set(skills.map((s) => s.group))];
  return (
    <div className="grid gap-3 pt-1">
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1 text-sm text-ink-2">{g}</p>
          <div className="flex flex-wrap gap-x-1 gap-y-1.5">
            {skills
              .filter((s) => s.group === g)
              .map((s) => {
                const p = picks[s.id];
                return (
                  <button
                    key={s.id}
                    aria-pressed={!!p}
                    onClick={() => onToggle(s)}
                    className={cx(
                      "rounded-control px-2 py-0.5 text-sm transition-colors",
                      p ? "font-semibold text-ink" : "text-ink-2 hover:bg-ink/[0.05] hover:text-ink",
                    )}
                  >
                    <span className="hl" data-on={!!p} data-by={p?.by}>
                      {s.name}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- Segmented */

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-2">
      <span className="text-ink-2">{label}</span>
      <div className="inline-flex rounded-control bg-desk-2 p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cx(
              "rounded-[4px] px-2.5 py-1 font-semibold transition-colors",
              value === o.value ? "bg-sheet text-ink shadow-sm" : "text-ink-2 hover:text-ink",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
