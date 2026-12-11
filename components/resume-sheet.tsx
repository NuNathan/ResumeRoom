"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BLOCKS, KEEP_WITH_NEXT, PARTS, pageStarts, pagesFilled, type Block } from "@/lib/pages";
import { PAPER, type Composed, type Entry } from "@/lib/compose";
import type { LetterDoc } from "@/lib/letter";
import type { Paper, Template } from "@/lib/types";
import { DEFAULT_SIZE, sameSize, sizeAt, sizeVars, type SheetSize } from "@/lib/size";
import { cx } from "./ui";

const PX_PER_PT = 96 / 72;

export function ResumeSheet({
  doc,
  template,
  paper,
  size,
  contentRef,
  emptyHint = "Highlight items to add them to this page.",
}: {
  doc: Composed;
  template: Template;
  paper: Paper;
  size?: SheetSize;
  contentRef?: React.Ref<HTMLDivElement>;
  emptyHint?: string;
}) {
  const isEmpty = !doc.summary && doc.sections.length === 0;
  return (
    <article className="sheet" data-template={template} data-paper={paper} style={sizeVars(size) as React.CSSProperties}>
      <div ref={contentRef}>
        <SheetHeader name={doc.name} contact={doc.contact} />
        {doc.summary && <p className="s-summary">{doc.summary}</p>}
        {doc.sections.map((s) => (
          <section key={s.key}>
            <h2>{s.title}</h2>
            {s.type === "skills" ? (
              <div className="s-skills">
                {s.groups.map((g) => (
                  <div key={g.group}>
                    <b>{g.group}:</b> {g.names.join(", ")}
                  </div>
                ))}
              </div>
            ) : (
              s.entries.map((e) => <SheetEntry key={e.id} e={e} />)
            )}
          </section>
        ))}
        {isEmpty && (
          <p
            className="mt-[60pt] text-center font-[family-name:var(--font-mona)] text-[11pt] text-ink-3"
            style={{ fontStyle: "normal" }}
          >
            {emptyHint}
          </p>
        )}
      </div>
    </article>
  );
}

function SheetHeader({ name, contact }: { name: string; contact: string[] }) {
  return (
    <header>
      {/* Not a heading: the sheet is a preview inside a page that has its own. */}
      <p className="s-name">{name || "Your name"}</p>
      {contact.length > 0 && (
        <p className="s-contact">
          {contact.map((c, i) => (
            <Fragment key={c}>
              {i > 0 && <span className="s-sep">{"\u2002|\u2002"}</span>}
              <span>{c}</span>
            </Fragment>
          ))}
        </p>
      )}
    </header>
  );
}

/** A cover letter on the page, in the same style as the resume it goes with. */
export function LetterSheet({
  letter,
  template,
  paper,
  contentRef,
}: {
  letter: LetterDoc;
  template: Template;
  paper: Paper;
  contentRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <article className="sheet" data-kind="letter" data-template={template} data-paper={paper}>
      <div ref={contentRef}>
        <SheetHeader name={letter.name} contact={letter.contact} />
        <p className="l-date">{letter.date}</p>
        {letter.to.length > 0 && (
          <p className="l-to">
            {letter.to.map((l, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {l}
              </Fragment>
            ))}
          </p>
        )}
        {letter.greeting && <p className="l-greeting">{letter.greeting}</p>}
        <div className="l-body">
          {letter.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        {letter.closing && <p className="l-closing">{letter.closing}</p>}
        <p className="l-signature">{letter.signature}</p>
      </div>
    </article>
  );
}

function SheetEntry({ e }: { e: Entry }) {
  return (
    <div className="s-entry">
      <div className="s-row">
        <span>
          <span className="s-primary">{e.primary}</span>
          {e.secondary && <>, {e.secondary}</>}
        </span>
        {e.date && <span className="s-date">{e.date}</span>}
      </div>
      {e.under && <div className="s-under">{e.under}</div>}
      {e.meta && <div className="s-sub">{e.meta}</div>}
      {e.details && <div className="s-detail">{e.details}</div>}
      {e.bullets.length > 0 && (
        <ul>
          {e.bullets.map((b, i) => (
            <li key={i}>{b}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** How many pages the content takes, and how much of them: 1.4 is a page and a bit. */
export type Fill = { pages: number; fill: number };

/** The sheet's layout as it stands: its top margin, its height, and its unbreakable pieces. */
function readLayout(c: HTMLElement): { padY: number; contentH: number; blocks: Block[] } {
  const sheet = c.parentElement!;
  // Where each unbreakable piece sits, at full size (the sheet on screen is scaled).
  const box = c.getBoundingClientRect();
  const k = box.height / (c.offsetHeight || 1) || 1;
  const block = (el: Element): Block => {
    const r = el.getBoundingClientRect();
    return { top: (r.top - box.top) / k, bottom: (r.bottom - box.top) / k, keepWithNext: el.matches(KEEP_WITH_NEXT) };
  };
  const blocks = [...c.querySelectorAll(BLOCKS)].map((el) => {
    const parts = el.matches(".s-entry") ? [...el.querySelectorAll(PARTS)].map(block) : [];
    return { ...block(el), ...(parts.length && { parts }) };
  });
  return { padY: parseFloat(getComputedStyle(sheet).paddingTop) || 0, contentH: c.offsetHeight, blocks };
}

/** Room fitting leaves at the foot of each page, at full size: about half a line. */
const FIT_SPARE = 6 * PX_PER_PT;

/**
 * The size that fills the pages best. It aims for the page count the content is closest to
 * (1.08 pages: one; 0.8: one), within the limit, and finds the largest size that still fits
 * that many, between the tightest and loosest fit (lib/size.ts). It tries each size on the
 * sheet itself, then puts the sheet's size back.
 */
function fitSize(c: HTMLElement, pageH: number, maxPages: number): SheetSize {
  const sheet = c.parentElement!;
  const was = sheet.style.cssText;
  const at = (d: number): Fill => {
    for (const [k, v] of Object.entries(sizeVars(sizeAt(d)))) sheet.style.setProperty(k, v);
    const { padY, contentH, blocks } = readLayout(c);
    // A little room to spare, so a page that only just fits here also fits in the PDF.
    const usable = pageH - padY * 2 - FIT_SPARE;
    const starts = pageStarts(blocks, usable);
    return { pages: starts.length, fill: pagesFilled(starts, contentH, usable) };
  };
  try {
    let pages = Math.min(maxPages, Math.max(1, Math.round(at(0).fill)));
    // Too much to pull onto that many pages: fill out one more instead, if allowed.
    const tightest = at(-1).pages;
    if (tightest > pages) pages = Math.min(maxPages, tightest);
    if (at(1).pages <= pages) return sizeAt(1);
    if (at(-1).pages > pages) return sizeAt(-1); // over the limit even at its tightest
    let lo = -1;
    let hi = 1;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid).pages <= pages) lo = mid;
      else hi = mid;
    }
    return sizeAt(lo);
  } finally {
    sheet.style.cssText = was;
  }
}

/** Space between pages in the preview, at full size. */
const PAGE_GAP = 40;

/**
 * Renders the sheet at true size, as the pages it prints on, scaled to the container width.
 * Pages break where the PDF would break them (lib/pages.ts). Reports how much it fills.
 */
export function ScaledSheet({
  doc,
  letter,
  template,
  paper,
  maxPages = 1,
  size,
  autoFit = false,
  onFit,
  onMeasure,
  clip = false,
  className,
  emptyHint,
}: {
  doc?: Composed;
  /** Show this cover letter instead of a resume. */
  letter?: LetterDoc;
  template: Template;
  paper: Paper;
  /** Pages past this many are marked as over. */
  maxPages?: number;
  /** The resume's size: its text, spacing and margins. */
  size?: SheetSize;
  /** Find the size that fills the pages best, in place of `size`, and report it with `onFit`. */
  autoFit?: boolean;
  onFit?: (size: SheetSize) => void;
  onMeasure?: (f: Fill) => void;
  /** Only the first page, as a thumbnail. */
  clip?: boolean;
  className?: string;
  emptyHint?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [contentH, setContentH] = useState(0);
  const [padY, setPadY] = useState(0);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const measureRef = useRef(onMeasure);
  const fitRef = useRef(onFit);
  const remeasure = useRef<() => void>(() => {});
  useEffect(() => {
    measureRef.current = onMeasure;
    fitRef.current = onFit;
  });
  /** The size fitting found, while it's on. */
  const [fitted, setFitted] = useState<SheetSize | null>(null);
  const reported = useRef<SheetSize | null>(null);
  const fitting = autoFit && !!doc && !clip;
  const shownSize = (fitting && fitted) || size || DEFAULT_SIZE;

  const pageW = PAPER[paper].widthPt * PX_PER_PT;
  const pageH = PAPER[paper].heightPt * PX_PER_PT;
  const scale = width ? width / pageW : 0;
  const kind = letter ? "letter" : "resume";

  useLayoutEffect(() => {
    const w = wrap.current;
    if (!w) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(w);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const c = content.current;
    if (!c) return;
    const measure = () => {
      if (!c.offsetParent && c.offsetHeight === 0) return; // not displayed
      const { padY: p, contentH: h, blocks: next } = readLayout(c);
      setPadY(p);
      setContentH(h);
      setBlocks((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    remeasure.current = measure;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
    // A different sheet means a different element to watch.
  }, [template, paper, kind]);

  // What's on the sheet, by value: a page can hand over equal content as a new object on
  // every render, and that mustn't measure or fit again (each fit reports to the page, which
  // re-renders it).
  const contentKey = useMemo(() => JSON.stringify(letter ?? doc ?? null), [doc, letter]);
  const sizeKey = `${shownSize.font} ${shownSize.spacing} ${shownSize.margin}`;

  // New content or a new size can move the breaks without changing the height.
  useLayoutEffect(() => remeasure.current(), [contentKey, sizeKey]);

  // Fit the pages again when what's on them, or how many it may take, changes; and once the
  // fonts have loaded, since they change every measure.
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    if (!fitting || fontsReady || typeof document === "undefined" || !document.fonts) return;
    let live = true;
    void document.fonts.ready.then(() => live && setFontsReady(true));
    return () => {
      live = false;
    };
  }, [fitting, fontsReady]);
  useLayoutEffect(() => {
    const c = content.current;
    if (!fitting || !c || (!c.offsetParent && c.offsetHeight === 0)) return;
    const next = fitSize(c, pageH, maxPages);
    setFitted((was) => (was && sameSize(was, next) ? was : next));
    // Only a size it hasn't told the page about yet.
    if (reported.current && sameSize(reported.current, next)) return;
    reported.current = next;
    fitRef.current?.(next);
  }, [fitting, contentKey, template, paper, maxPages, pageH, fontsReady]);

  const usable = pageH - padY * 2;
  const starts = useMemo(() => pageStarts(blocks, usable), [blocks, usable]);
  const pages = contentH ? starts.length : 1;
  const fill = pagesFilled(starts, contentH, usable);

  useEffect(() => {
    if (contentH) measureRef.current?.({ pages, fill });
  }, [pages, fill, contentH]);

  const shown = clip ? 1 : pages;
  const totalH = shown * pageH + (shown - 1) * PAGE_GAP;
  const sheet = (ref?: React.Ref<HTMLDivElement>) =>
    letter ? (
      <LetterSheet letter={letter} template={template} paper={paper} contentRef={ref} />
    ) : (
      doc && <ResumeSheet doc={doc} template={template} paper={paper} size={shownSize} contentRef={ref} emptyHint={emptyHint} />
    );

  return (
    <div
      ref={wrap}
      className={cx("relative w-full", className)}
      style={{ height: scale ? totalH * scale : undefined, aspectRatio: scale ? undefined : `${pageW} / ${pageH}` }}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ width: pageW, height: totalH, transform: `scale(${scale})`, visibility: scale ? "visible" : "hidden" }}
      >
        {Array.from({ length: shown }, (_, i) => {
          const from = starts[i] ?? 0;
          const to = clip ? Infinity : (starts[i + 1] ?? Infinity);
          // The first page shows its top margin as styled; later ones start at the content.
          const clipTop = i === 0 ? 0 : padY;
          const over = !clip && i >= maxPages;
          return (
            <div
              key={i}
              // The first page holds the whole content for screen readers; the rest repeat it.
              aria-hidden={i > 0 || undefined}
              className={cx("absolute inset-x-0 rounded-paper bg-sheet shadow-paper", over && "outline-4 outline-red")}
              style={{ top: i * (pageH + PAGE_GAP), height: pageH }}
            >
              {i > 0 && (
                <span
                  className={cx(
                    "absolute right-0 bottom-full mb-1.5 font-[family-name:var(--font-mona)] text-[20px] font-semibold",
                    over ? "text-red" : "text-ink-3",
                  )}
                >
                  Page {i + 1}
                  {over && ` · past the ${maxPages}-page limit`}
                </span>
              )}
              <div
                className="absolute inset-x-0 overflow-hidden rounded-paper"
                style={{ top: clipTop, height: Math.min(pageH, padY + (to - from)) - clipTop }}
              >
                <div className="absolute inset-x-0" style={{ top: -from - clipTop }}>
                  {sheet(i === 0 ? content : undefined)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
