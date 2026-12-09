"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PAPER, type Composed, type Entry } from "@/lib/compose";
import type { LetterDoc } from "@/lib/letter";
import type { Paper, Template } from "@/lib/types";
import { cx } from "./ui";

const PX_PER_PT = 96 / 72;

export function ResumeSheet({
  doc,
  template,
  paper,
  contentRef,
  emptyHint = "Highlight items to add them to this page.",
}: {
  doc: Composed;
  template: Template;
  paper: Paper;
  contentRef?: React.Ref<HTMLDivElement>;
  emptyHint?: string;
}) {
  const isEmpty = !doc.summary && doc.sections.length === 0;
  return (
    <article className="sheet" data-template={template} data-paper={paper}>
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
      <h1>{name || "Your name"}</h1>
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
      {e.meta && <div className="s-sub">{e.meta}</div>}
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

export type Fill = { pages: number; fill: number };

/**
 * Renders the sheet at true size and scales it to the container width.
 * Reports how much of the page the content uses.
 */
export function ScaledSheet({
  doc,
  letter,
  template,
  paper,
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
  onMeasure?: (f: Fill) => void;
  clip?: boolean;
  className?: string;
  emptyHint?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [contentH, setContentH] = useState(0);
  const [padY, setPadY] = useState(0);
  const measureRef = useRef(onMeasure);
  useEffect(() => {
    measureRef.current = onMeasure;
  });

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
      const sheet = c.parentElement!;
      setPadY(parseFloat(getComputedStyle(sheet).paddingTop) || 0);
      setContentH(c.offsetHeight);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
    // A different sheet means a different element to watch.
  }, [template, paper, kind]);

  const usable = pageH - padY * 2;
  const pages = contentH && usable > 0 ? Math.max(1, Math.ceil((contentH - 1) / usable)) : 1;
  const fill = usable > 0 ? contentH / usable : 0;

  useEffect(() => {
    if (contentH) measureRef.current?.({ pages, fill });
  }, [pages, fill, contentH]);

  const totalH = clip ? pageH : Math.max(pageH, contentH + padY * 2);

  return (
    <div ref={wrap} className={cx("relative w-full", className)} style={{ height: scale ? totalH * scale : undefined, aspectRatio: scale ? undefined : `${pageW} / ${pageH}` }}>
      <div
        className="absolute top-0 left-0 origin-top-left overflow-hidden rounded-paper shadow-paper"
        style={{ width: pageW, height: totalH, transform: `scale(${scale})`, visibility: scale ? "visible" : "hidden" }}
      >
        {letter ? (
          <LetterSheet letter={letter} template={template} paper={paper} contentRef={content} />
        ) : (
          doc && <ResumeSheet doc={doc} template={template} paper={paper} contentRef={content} emptyHint={emptyHint} />
        )}
        {!clip &&
          Array.from({ length: pages - 1 }, (_, i) => (
            <div
              key={i}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-red"
              style={{ top: padY + usable * (i + 1) }}
            >
              <span className="absolute top-1 right-3 rounded bg-red px-2 py-0.5 font-[family-name:var(--font-mona)] text-[13px] font-semibold text-white">
                Page {i + 2} starts here
              </span>
            </div>
          ))}
      </div>
    </div>
  );
}
