"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, ChevronDown, Download, LoaderCircle, RotateCcw } from "lucide-react";
import { compose, PAPER, TEMPLATES } from "@/lib/compose";
import { downloadLetterPdf, downloadResumePdf, pdfFilename } from "@/lib/download";
import { blankLetter, composeLetter } from "@/lib/letter";
import { educationRows, formatMonth, formatRange, plural } from "@/lib/format";
import { KINDS, SECTION_ORDER, hasBullets, itemTitle, mergeOrder, sectionOrder } from "@/lib/kinds";
import { pickForJob, trimOnce, withYourLines, type PickResult } from "@/lib/pick";
import { errorMessage, setPicks, startReadJob, startTailor, updateResume, useAiLive, type ResumePatch } from "@/lib/store";
import type { AiLive, AiRun, ContactField, Item, ItemKind, ItemOf, Paper, Pick, Resume, SectionKind, Template } from "@/lib/types";
import { useApp } from "./app-shell";
import { PackNote, showPacks } from "./packs";
import { ScaledSheet, type Fill } from "./resume-sheet";
import { SizeControl } from "./size-control";
import { DEFAULT_SIZE, sameSize, type SheetSize } from "@/lib/size";
import { SortableSections, type SectionBlock } from "./sortable-sections";
import { CoverLetterEditor } from "./cover-letter";
import { CompanyNotes, JobNotes, RunSteps, Steps, Thinking, Warning } from "./ai-notes";
import { needsJob, planFor, settledRun, writesLetter } from "@/convex/aiPlan";
import { MAX_PAGES } from "@/convex/validators";
import { Button, Segmented, cx, toast } from "./ui";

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

/**
 * AI in this tab. Claude runs on the server and reports on the resume (`resume.ai`);
 * "starting" covers the moment before it does. When AI isn't set up on the server,
 * "matching" and "matched" are the keyword fallback, which runs here in the browser.
 */
type AiState =
  | { status: "idle" }
  | { status: "starting"; task: "job" | "tailor" }
  | { status: "matching"; step: number }
  | { status: "matched"; result: PickResult };

const MATCH_STEPS = ["Reading the job post", "Scoring your library", "Fitting it on one page"];

/** Picked from like sections, but printed in the header, so they can't move. */

/** An item's line ids, in order. */
function linesOf(items: Item[], id: string): string[] {
  const item = items.find((i) => i.id === id);
  return item && hasBullets(item) ? item.bullets.map((b) => b.id) : [];
}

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

  // What a running AI run has so far: its thinking, and its picks or letter as they come in.
  // A run past its time limit has died; it shows as failed, so it can't hold the page up.
  const aiRun = resume.ai && settledRun(resume.ai);
  const running = aiRun?.status === "running" && aiRun.task !== "job" ? aiRun : undefined;
  const live = useAiLive(resume.id, !!running);
  const streamedPicks = running?.task === "tailor" && live?.picks?.length ? live.picks : undefined;
  const streamedLetter = running && writesLetter(running) ? live?.letter : undefined;
  // While AI chooses, its picks so far stand in for its earlier ones. Yours stay either way.
  const picks = useMemo(() => {
    if (!streamedPicks) return resume.picks;
    const known = new Set(items.map((i) => i.id));
    const next: Resume["picks"] = {};
    const fresh = new Map(streamedPicks.filter((p) => known.has(p.itemId)).map((p) => [p.itemId, p]));
    for (const [id, p] of Object.entries(resume.picks)) if (p.by === "you") next[id] = p;
    // The run's picks so far, with the lines you added under earlier AI picks.
    const old = Object.entries(resume.picks).filter(([, p]) => p.by === "ai" && p.yours?.length);
    for (const id of new Set([...fresh.keys(), ...old.map(([id]) => id)])) {
      if (next[id]) continue;
      const kept = withYourLines(resume.picks[id], fresh.get(id), linesOf(items, id));
      if (kept) next[id] = kept;
    }
    return next;
  }, [streamedPicks, resume.picks, items]);
  // AI may switch the resume to Compact to fit more: the page shows it as soon as it says so.
  const template = (running?.task === "tailor" && live?.template) || resume.template;
  const letterTemplate = resume.letterTemplate ?? resume.template;
  /** Items AI picked in the run still going, so they show as not yet final. */
  const pending = useMemo(() => new Set(streamedPicks?.map((p) => p.itemId)), [streamedPicks]);

  /** The section order while one is being dragged, so the preview follows along. */
  const [draftOrder, setDraftOrder] = useState<SectionKind[] | null>(null);
  const savedOrder = useMemo(() => sectionOrder(resume), [resume]);
  const order = draftOrder ?? savedOrder;
  const doc = useMemo(() => compose(state, { ...resume, picks, sections: order }), [state, resume, picks, order]);
  // Before a letter's started, preview the blank one it would start as; while AI writes, its draft.
  const letterDoc = useMemo(
    () => composeLetter(state, { ...resume, letter: streamedLetter ?? resume.letter ?? blankLetter(resume.target) }),
    [state, resume, streamedLetter],
  );
  const onLetter = tab === "letter";
  const switchTab = (next: Tab) => {
    setTab(next);
    router.replace(`/resumes/${resume.id}${next === "letter" ? "?tab=letter" : ""}`, { scroll: false });
  };
  const pickedCount = Object.keys(picks).length;
  /** Writes apply instantly (optimistic) and sync in the background; say so if one fails. */
  const report = (p: Promise<unknown>) =>
    void p.catch((e) => toast(errorMessage(e, "Couldn't save that change. Check your connection.")));
  const set = (patch: ResumePatch) => report(updateResume(resume.id, patch));

  /* ---------- Size ---------- */
  // Fitting finds the size on the page; it's saved so downloads and thumbnails match.
  const autoFit = resume.autoFit !== false;
  const [sizeDraft, setSizeDraft] = useState<SheetSize | null>(null);
  const [fitted, setFitted] = useState<SheetSize | null>(null);
  const shownSize = sizeDraft ?? (autoFit ? fitted : null) ?? resume.size ?? DEFAULT_SIZE;
  useEffect(() => {
    if (!autoFit || !fitted || sameSize(fitted, resume.size ?? DEFAULT_SIZE)) return;
    const t = setTimeout(() => set({ size: fitted }), 600);
    return () => clearTimeout(t);
  }, [autoFit, fitted, resume.size]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPicksWith = (fn: (picks: Resume["picks"]) => Resume["picks"]) =>
    report(setPicks(resume.id, fn(latest.current.resume.picks)));

  /* ---------- AI ---------- */
  const fillRef = useRef(fill);
  const [fitting, setFitting] = useState(false);
  /** Write the cover letter at the same time as choosing. The new resume dialog can ask for it. */
  const [withLetter, setWithLetter] = useState(() => search.get("pick") === "ai" && search.get("letter") === "1");
  /** Picks (and the letter, if AI rewrote it too) from before this tab's last AI run, for Undo. */
  const [undoTo, setUndoTo] = useState<{ picks: Resume["picks"]; template: Template; letter?: Resume["letter"] | null } | null>(null);
  /** The server run this tab has watched, so a result from days ago doesn't show as news. */
  const [watched, setWatched] = useState<string | null>(null);
  // Reading the job and choosing both show in the job panel; the letter has its own tab.
  const run = aiRun && aiRun.task !== "letter" ? aiRun : undefined;
  // Steps advance from state, so React's double-mount in dev and hidden routes can't strand a run.
  const latest = useRef({ resume, items });
  useEffect(() => {
    latest.current = { resume, items };
  });

  // Watch runs as they happen (here or in another tab), and fit the page once the picks land:
  // when the run ends, or as soon as they're saved if the letter is still being written.
  // Adjusted while rendering, as React suggests for state that follows a prop.
  const runKey = run && `${run.id}:${run.status}:${run.step}`;
  const [seenKey, setSeenKey] = useState(runKey);
  if (run && runKey !== seenKey) {
    setSeenKey(runKey);
    const sawRunning = !!seenKey?.startsWith(`${run.id}:running:`);
    if (run.status === "running") {
      setWatched(run.id);
      if (ai.status === "starting") setAi({ status: "idle" });
      if (sawRunning && run.task === "tailor" && run.step === "writing") setFitting(true);
    } else if (sawRunning) {
      setWatched(run.id);
      setAi({ status: "idle" });
      if (run.status === "done" && run.task === "tailor") setFitting(true);
    }
  }

  // Keyword matching, when AI isn't set up on the server.
  useEffect(() => {
    if (ai.status !== "matching") return;
    const t = setTimeout(() => {
      if (ai.step < MATCH_STEPS.length - 1) return setAi({ status: "matching", step: ai.step + 1 });
      const { resume: r0, items: all } = latest.current;
      const result = pickForJob(all, r0.target.posting, r0.target.role);
      // Keep anything you picked yourself; replace earlier AI picks.
      const yours = Object.fromEntries(Object.entries(r0.picks).filter(([, p]) => p.by === "you"));
      const next: Resume["picks"] = {};
      for (const id of new Set([...Object.keys(result.picks), ...Object.keys(r0.picks)])) {
        if (yours[id]) continue;
        const kept = withYourLines(r0.picks[id], result.picks[id], linesOf(all, id));
        if (kept) next[id] = kept;
      }
      void setPicks(r0.id, { ...next, ...yours }).catch((e) => toast(errorMessage(e, "Couldn't save the AI picks.")));
      setAi({ status: "matched", result });
      setFitting(true);
    }, 750);
    return () => clearTimeout(t);
  }, [ai]);

  // AI aims for the page limit, but only the real layout knows. Trim its picks until they fit.
  useEffect(() => {
    if (!fitting) return;
    const t = setTimeout(() => {
      const { resume: r, items: all } = latest.current;
      if (fillRef.current.pages <= (r.maxPages ?? 1)) return setFitting(false);
      const next = trimOnce(all, r.picks, r.target.posting, r.target.role);
      if (!next) return setFitting(false);
      void setPicks(r.id, next).catch(() => setFitting(false));
    }, 140);
    return () => clearTimeout(t);
  }, [fitting, resume.picks]);

  const busy = ai.status === "starting" || ai.status === "matching" || run?.status === "running";

  async function runAi(alsoLetter = withLetter) {
    if (busy) return;
    const was = latest.current.resume;
    setUndoTo({ picks: was.picks, template: was.template, ...(alsoLetter && { letter: was.letter ?? null }) });
    setAi({ status: "starting", task: "tailor" });
    try {
      const started = await startTailor(resume.id, alsoLetter);
      if (started === "buy") {
        setAi({ status: "idle" });
        setUndoTo(null);
        showPacks();
      }
      if (started === "off") {
        setAi({ status: "matching", step: 0 });
        if (alsoLetter) {
          setUndoTo({ picks: was.picks, template: was.template });
          toast("AI isn't set up on this server, so it only picked. Start the letter from the template on the Cover letter tab.");
        }
      }
    } catch (e) {
      toast(errorMessage(e, "Couldn't start AI. Check your connection and try again."));
      setAi({ status: "idle" });
      // Nothing started, so there's nothing to undo: a later run mustn't offer these picks back.
      setUndoTo(null);
    }
  }

  async function readJob() {
    if (busy) return;
    setAi({ status: "starting", task: "job" });
    try {
      const started = await startReadJob(resume.id);
      if (started !== "started") setAi({ status: "idle" });
      if (started === "off") toast("Reading job posts isn't set up on this server.");
      if (started === "current") toast("This job post has already been read.");
      if (started === "buy") showPacks();
    } catch (e) {
      toast(errorMessage(e, "Couldn't start reading the job post. Check your connection and try again."));
      setAi({ status: "idle" });
    }
  }

  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || search.get("pick") !== "ai") return;
    autoRan.current = true;
    router.replace(`/resumes/${resume.id}`, { scroll: false });
    void runAi();
    // runAi reads the latest resume through a ref; running once per visit is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      const adding = !current.includes(bulletId);
      const nextIds = adding ? [...current, bulletId] : current.filter((x) => x !== bulletId);
      const ordered = item.bullets.map((b) => b.id).filter((x) => nextIds.includes(x));
      const bullets = ordered.length === item.bullets.length ? undefined : ordered;
      if (p.by === "you") return { ...picks, [item.id]: { ...p, bullets } };
      // Under an AI pick, a line you add is yours, so later AI runs keep it; the item stays the AI's.
      const yours = adding ? [...(p.yours ?? []), bulletId] : (p.yours ?? []).filter((x) => x !== bulletId);
      const pick: Pick = { ...p, bullets, yours: yours.length ? yours : undefined };
      if (!pick.yours) delete pick.yours;
      return { ...picks, [item.id]: pick };
    });
  }

  async function download() {
    setDownloading(true);
    try {
      const name = pdfFilename(state.profile.name, onLetter ? `${resume.title} cover letter` : resume.title);
      if (onLetter) await downloadLetterPdf(letterDoc, letterTemplate, resume.paper, name);
      else await downloadResumePdf(doc, resume.template, resume.paper, shownSize, name);
      toast(`Downloaded ${name}`);
    } catch (e) {
      console.error(e);
      toast("Couldn't build the PDF. Check your connection and try again.");
    } finally {
      setDownloading(false);
    }
  }

  /** Show or leave off your email or phone. */
  function toggleContact(field: ContactField) {
    const hide = new Set(resume.hideContact);
    if (hide.has(field)) hide.delete(field);
    else hide.add(field);
    set({ hideContact: [...hide] });
  }

  /**
   * What prints under your name: email and phone from your details, then the links you pick.
   * Pinned at the top with the summary.
   */
  function contactBlock(): SectionBlock {
    const hidden = new Set(resume.hideContact);
    const own = CONTACT_FIELDS.filter((f) => !onlyPicked || (!hidden.has(f.key) && state.profile[f.key].trim()));
    const links = items.filter((i) => i.kind === "link" && (!onlyPicked || picks[i.id]));
    const saved = CONTACT_FIELDS.filter((f) => state.profile[f.key].trim());
    const shown = saved.filter((f) => !hidden.has(f.key)).length;
    const allLinks = items.filter((i) => i.kind === "link");
    return {
      key: "contact",
      title: "Contact",
      count: `${shown + allLinks.filter((i) => picks[i.id]).length} of ${saved.length + allLinks.length}`,
      aside: "Prints under your name",
      content: (
        <ul className="divide-y divide-rule">
          {own.map((f) => (
            <ContactRow
              key={f.key}
              label={f.label}
              value={state.profile[f.key].trim()}
              on={!hidden.has(f.key)}
              onToggle={() => toggleContact(f.key)}
            />
          ))}
          {links.map((item) => (
            <PickRow
              key={item.id}
              item={item}
              pick={picks[item.id]}
              pending={pending.has(item.id)}
              onToggle={toggle}
              onToggleBullet={toggleBullet}
            />
          ))}
        </ul>
      ),
    };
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
      aside: k === "summary" ? "Pick one, prints at the top" : undefined,
      content:
        k === "skill" ? (
          <SkillPicker skills={list as ItemOf<"skill">[]} picks={picks} pending={pending} onToggle={toggle} />
        ) : (
          <ul className="divide-y divide-rule">
            {list.map((item) => (
              <PickRow
                key={item.id}
                item={item}
                pick={picks[item.id]}
                pending={pending.has(item.id)}
                onToggle={toggle}
                onToggleBullet={toggleBullet}
              />
            ))}
          </ul>
        ),
    };
  }

  const shownFill = onLetter ? letterFill : fill;
  // A letter is always one page; the resume's limit is yours to set.
  const maxPages = onLetter ? 1 : (resume.maxPages ?? 1);
  const over = shownFill.pages > maxPages;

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
          <FillMeter fill={shownFill} max={maxPages} />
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
        className="relative grid grid-cols-[minmax(0,1fr)] gap-10 pt-6 pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,34rem)_minmax(0,1fr)] xl:gap-14"
      >
        {/* ---------------- Left: choose, or write the letter ---------------- */}
        <div className={cx("min-w-0 [overflow-wrap:anywhere]", mobileView !== "pick" && "hidden lg:block")}>
          {onLetter ? (
            <CoverLetterEditor resume={resume} live={live} onChange={(letter) => set({ letter })} />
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
            run={run && (run.status === "running" || run.id === watched) ? run : undefined}
            live={run?.task === "tailor" ? live : null}
            withLetter={withLetter}
            setWithLetter={setWithLetter}
            onRun={() => void runAi()}
            onRead={() => void readJob()}
            onOpenLetter={() => switchTab("letter")}
            onUndo={
              undoTo &&
              (() => {
                setPicksWith(() => undoTo.picks);
                // AI may have switched the style to fit more: put it back too.
                if (resume.template !== undoTo.template) set({ template: undoTo.template });
                const letter = undoTo.letter !== undefined && run?.plan.includes("writing") && !run.letterError;
                if (letter) set({ letter: undoTo.letter });
                setUndoTo(null);
                setAi({ status: "idle" });
                setWatched(null);
                toast(letter ? "Undid AI picks and the cover letter" : "Undid AI picks");
              })
            }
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
              pinned={[sectionBlock("summary"), contactBlock()].filter((b): b is SectionBlock => !!b)}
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
              {/* The resume and its letter each have their own style. */}
              <Segmented
                label="Style"
                value={onLetter ? letterTemplate : template}
                options={(Object.keys(TEMPLATES) as Template[]).map((t) => ({ value: t, label: TEMPLATES[t].label }))}
                onChange={(t) => set(onLetter ? { letterTemplate: t } : { template: t })}
              />
              <Segmented
                label="Paper"
                value={resume.paper}
                options={(Object.keys(PAPER) as Paper[]).map((p) => ({ value: p, label: PAPER[p].label }))}
                onChange={(paper) => set({ paper })}
              />
              {!onLetter && (
                <Segmented
                  label="Pages"
                  value={String(maxPages)}
                  options={Array.from({ length: MAX_PAGES }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
                  onChange={(n) => set({ maxPages: Number(n) })}
                />
              )}
              {!onLetter && <SizeControl autoFit={autoFit} shown={shownSize} onChange={set} onPreview={setSizeDraft} />}
            </div>
            <div className="max-h-[calc(100dvh-9.5rem)] overflow-y-auto overscroll-contain rounded-paper pb-2 [scrollbar-width:thin] max-lg:max-h-none">
              {onLetter ? (
                <ScaledSheet letter={letterDoc} template={letterTemplate} paper={resume.paper} onMeasure={setLetterFill} />
              ) : (
                <ScaledSheet
                  doc={doc}
                  template={template}
                  paper={resume.paper}
                  maxPages={maxPages}
                  size={sizeDraft ?? resume.size}
                  autoFit={autoFit && !sizeDraft}
                  onFit={(s) => setFitted((was) => (was && sameSize(was, s) ? was : s))}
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
                  : `This runs onto page ${shownFill.pages}, past your ${maxPages === 1 ? "one-page" : `${maxPages}-page`} limit. Remove a few lines, switch to the Compact style, or allow more pages.`}
              </p>
            )}
            {onLetter && <p className="mt-3 text-sm text-ink-2">The letter has its own style; the paper size matches the resume. The date is the day you download it.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Fill meter */

function FillMeter({ fill, max }: { fill: Fill; max: number }) {
  // How much of the allowed pages is used.
  const pct = Math.round((fill.fill / max) * 100);
  const over = fill.pages > max;
  const label = over
    ? `Runs onto page ${fill.pages}`
    : fill.fill === 0
      ? "Empty page"
      : max === 1
        ? `${pct}% of one page`
        : `${fill.fill.toFixed(1)} of ${max} pages`;
  return (
    <div className="flex items-center gap-2.5" title={max === 1 ? "How much of one page your picks fill" : `How much of your ${max} pages your picks fill`}>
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
  run,
  live,
  withLetter,
  setWithLetter,
  onRun,
  onRead,
  onOpenLetter,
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
  /** The server run (reading the job or choosing), once this tab has seen it. */
  run?: AiRun;
  /** What the choosing run has so far. */
  live: AiLive | null;
  withLetter: boolean;
  setWithLetter: (on: boolean) => void;
  onRun: () => void;
  onRead: () => void;
  onOpenLetter: () => void;
  onUndo: (() => void) | null;
}) {
  const { account } = useApp();
  const t = resume.target;
  const working = ai.status === "starting" || run?.status === "running";
  const company = t.company.trim();
  // Whether there's a new job post to read: a link or pasted text that hasn't been read yet.
  const unread = needsJob(t, resume);
  const alsoLetter = (
    <label className="flex basis-full items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-pen" checked={withLetter} onChange={(e) => setWithLetter(e.target.checked)} />
      {resume.letter ? "Also rewrite the cover letter" : "Also write the cover letter"}
      <span className="text-ink-2">at the same time</span>
    </label>
  );
  const wrote = run?.status === "done" && run.task === "tailor" && run.plan.includes("writing");
  return (
    // AI text (notes, sources, thinking) can hold long links: they break rather than widen the panel.
    <section aria-labelledby="job-h" className="min-w-0 rounded-paper bg-sheet shadow-paper [overflow-wrap:anywhere]">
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
            <span className="mb-1 block text-sm font-semibold">Link to the job post</span>
            <input
              type="url"
              inputMode="url"
              className="field"
              placeholder="https://… AI opens it, summarizes the post and looks up the company"
              value={t.url ?? ""}
              onChange={(e) => onChange({ ...t, url: e.target.value })}
            />
          </label>
          <label className="col-span-2">
            <span className="mb-1 block text-sm font-semibold">Job post</span>
            <textarea
              rows={7}
              className="field text-sm leading-relaxed"
              placeholder="Paste the job description, or add the link above and AI will read it"
              value={t.posting}
              onChange={(e) => onChange({ ...t, posting: e.target.value })}
            />
          </label>
          {unread && !working && (
            <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button size="sm" onClick={onRead}>
                <span className="swatch" data-by="ai" /> Read job post
              </Button>
              <span className="text-sm text-ink-2">Summarizes it and looks up {company || "the company"}.</span>
            </div>
          )}
        </div>
      )}

      <div className="rounded-b-paper border-t border-rule bg-desk/40 px-5 py-4">
        {working ? (
          <div>
            <RunSteps
              run={run?.status === "running" ? run : undefined}
              plan={planFor(ai.status === "starting" ? ai.task : "tailor", t, resume, true, ai.status === "starting" && withLetter)}
              company={company}
              itemCount={itemCount}
            />
            {run?.status === "running" && run.step === "choosing" && (
              <Thinking text={live?.thinking}>
                {live?.picks?.length ? `${plural(live.picks.length, "item")} picked so far` : null}
              </Thinking>
            )}
            {run?.status === "running" && run.task === "tailor" && run.step === "writing" && (
              <>
                <p className="mt-3 text-sm">
                  <span className="font-semibold">Your picks are in.</span> AI is still writing the cover letter.{" "}
                  <button onClick={onOpenLetter} className="font-semibold text-pen underline-offset-4 hover:underline">
                    Watch it write
                  </button>
                </p>
                <Thinking text={live?.letterThinking} />
              </>
            )}
            <p className="mt-3 text-sm text-ink-2">
              {(run?.task ?? (ai.status === "starting" && ai.task)) === "job"
                ? "This takes a few seconds. You can keep working meanwhile."
                : "This takes a minute or two. You can leave this page; the picks will be here when you come back."}
            </p>
          </div>
        ) : ai.status === "matching" ? (
          <Steps
            steps={MATCH_STEPS.map((s, i) => (i === 1 ? `Scoring ${plural(itemCount, "item")} in your library` : s))}
            current={ai.step}
          />
        ) : run?.status === "error" ? (
          <div role="alert">
            <p className="flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red" aria-hidden="true" />
              <span>
                <span className="font-semibold">AI couldn&apos;t finish.</span> {run.error}
              </span>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={run.task === "job" ? onRead : onRun}>
                <span className="swatch" data-by="ai" /> Try again
              </Button>
            </div>
          </div>
        ) : (run?.status === "done" && run.task === "tailor") || ai.status === "matched" ? (
          <div aria-live="polite">
            <p className="text-sm">
              <span className="font-semibold">
                {fitting
                  ? (resume.maxPages ?? 1) > 1
                    ? `Fitting it on ${resume.maxPages} pages…`
                    : "Fitting it on one page…"
                  : aiCount
                    ? `AI picked ${plural(aiCount, "item")}.`
                    : "AI didn't find anything in your library for this job."}
              </span>{" "}
              {ai.status === "matched"
                ? ai.result.matched.length > 0
                  ? `${ai.result.matching} of them mention what the job asks for: ${ai.result.matched.slice(0, 6).join(", ")}${ai.result.matched.length > 6 ? ", and more" : ""}.`
                  : "The job post didn't name skills from your library, so it chose your most recent work."
                : run?.note}{" "}
              Your own picks were kept.
              {wrote && !run.letterError && " It wrote your cover letter too."}
            </p>
            {wrote && run.letterError && <Warning text={`The cover letter wasn't written: ${run.letterError}`} />}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={onRun}>
                <span className="swatch" data-by="ai" /> Pick again
              </Button>
              {wrote && !run.letterError && (
                <Button size="sm" variant="ghost" onClick={onOpenLetter}>
                  Open cover letter
                </Button>
              )}
              {onUndo && (
                <Button size="sm" variant="ghost" onClick={onUndo}>
                  <RotateCcw className="size-3.5" /> Undo
                </Button>
              )}
              {alsoLetter}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              onClick={onRun}
              className="inline-flex h-10 items-center gap-2.5 rounded-control bg-ink px-4 text-sm font-semibold text-white hover:bg-[#252e5c] active:translate-y-px"
            >
              <span className="swatch" data-by="ai" />
              Let AI choose
            </button>
            <p className="min-w-0 flex-1 basis-48 text-sm text-ink-2">
              {t.posting.trim() || t.url?.trim()
                ? `Highlights what fits ${unread ? "once the job post is read" : "the job post"}${company ? ` and ${company}` : ""}, and keeps it to ${(resume.maxPages ?? 1) === 1 ? "one page" : `${resume.maxPages} pages`}. Your own picks stay.`
                : company
                  ? `Picks for the role and ${company}. Add the job post or its link for better picks.`
                  : "Add the job post or a link to it first for the best picks."}
            </p>
            {alsoLetter}
            <PackNote billing={account.billing} />
          </div>
        )}
        {resume.jobSummary?.note && !working && <Warning text={resume.jobSummary.note} />}
      </div>
      {!working && resume.jobSummary && <JobNotes job={resume.jobSummary} />}
      {!working && resume.companyResearch && <CompanyNotes company={resume.companyResearch} />}
    </section>
  );
}

/* ---------------------------------------------------------------- Rows */

const CONTACT_FIELDS: { key: ContactField; label: string }[] = [
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
];

/** Your email or phone, on or off for this resume. Without one saved, a way to add it. */
function ContactRow({ label, value, on, onToggle }: { label: string; value: string; on: boolean; onToggle: () => void }) {
  if (!value)
    return (
      <li className="flex items-start gap-3 px-1 py-3.5">
        <span aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 rounded-[4px] border-[1.5px] border-dashed border-rule-strong" />
        <span className="text-sm text-ink-2">
          <span className="font-semibold text-ink">{label}</span> isn&apos;t in your details.{" "}
          <Link href="/library" className="font-semibold text-pen underline-offset-4 hover:underline">
            Add it in your library
          </Link>
        </span>
      </li>
    );
  return (
    <li className="py-2.5">
      <button
        aria-pressed={on}
        onClick={onToggle}
        className="group flex w-full items-start gap-3 rounded-control px-1 py-1 text-left hover:bg-ink/[0.035]"
      >
        <Box on={on} by="you" />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">
            <span className="hl" data-on={on} data-by="you">
              {label}
            </span>
          </span>
          <span className="block truncate text-sm text-ink-2">{value}</span>
        </span>
      </button>
    </li>
  );
}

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
    case "education": {
      const { title, under } = educationRows(item);
      return { title, sub: under, date: formatRange(item.start, item.end) };
    }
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
  pending,
  onToggle,
  onToggleBullet,
}: {
  item: Item;
  pick?: Pick;
  /** AI picked it in the run still going. */
  pending: boolean;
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
            <span className="hl" data-on={on} data-by={pick?.by} data-live={pending}>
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
                    {/* A line you added under an AI pick is yours, highlighted as yours. */}
                    <span className="hl" data-on={bOn} data-by={pick?.yours?.includes(b.id) ? "you" : pick?.by}>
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
  pending,
  onToggle,
}: {
  skills: ItemOf<"skill">[];
  picks: Resume["picks"];
  /** Skills AI picked in the run still going. */
  pending: Set<string>;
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
                    <span className="hl" data-on={!!p} data-by={p?.by} data-live={pending.has(s.id)}>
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

