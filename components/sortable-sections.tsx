"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ChevronDown, GripVertical } from "lucide-react";
import { move } from "@/lib/kinds";
import { cx } from "./ui";

export type SectionBlock<K extends string = string> = {
  key: K;
  title: string;
  /** Shown after the title, like "3 of 8". */
  count?: ReactNode;
  /** Shown at the end of the heading row, like "Pick one". */
  aside?: ReactNode;
  content: ReactNode;
};

/** How far the pointer moves before a press on the handle becomes a drag. */
const DRAG_THRESHOLD = 4;

/**
 * Foldable sections. `pinned` ones stay at the top; `sections` can be dragged by their
 * handle (or moved with the arrow keys) into a new order. While dragging, every section
 * folds so the whole list fits on screen.
 */
export function SortableSections<K extends string>({
  pinned,
  sections,
  onPreview,
  onMove,
  toolbar,
}: {
  pinned: SectionBlock[];
  sections: SectionBlock<K>[];
  /** The order on screen while dragging, for a live preview; null once dropped. */
  onPreview: (order: K[] | null) => void;
  /** A new order for the movable sections. */
  onMove: (order: K[]) => void;
  /** Extra controls next to "Fold all". */
  toolbar?: ReactNode;
}) {
  const keys = sections.map((s) => s.key);
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [drag, setDrag] = useState<{ key: K; order: K[]; height: number } | null>(null);
  const [message, setMessage] = useState("");
  const hint = useId();

  const root = useRef<HTMLDivElement>(null);
  const blocks = useRef(new Map<string, HTMLElement>());
  const handles = useRef(new Map<string, HTMLButtonElement>());
  /** A press on a handle that hasn't moved far enough to count as a drag yet. */
  const press = useRef<{ key: K; y: number } | null>(null);
  /** Keeps a section at the same place on screen across a fold or unfold. */
  const anchor = useRef<{ key: string; top: number } | null>(null);
  const refocus = useRef<string | null>(null);

  const dragging = drag !== null;
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    const el = a && blocks.current.get(a.key);
    if (a && el) window.scrollBy(0, el.getBoundingClientRect().top - a.top);
  }, [dragging]);

  // Moving a focused element in the page drops its focus; give it back after a keyboard move.
  useEffect(() => {
    if (!refocus.current) return;
    handles.current.get(refocus.current)?.focus();
    refocus.current = null;
  });

  const titleOf = (key: string) => sections.find((s) => s.key === key)?.title ?? key;
  const holdInPlace = (key: string) => {
    const el = blocks.current.get(key);
    if (el) anchor.current = { key, top: el.getBoundingClientRect().top };
  };

  function commit(order: K[], key: K) {
    if (order.join() === keys.join()) return;
    onMove(order);
    const at = order.indexOf(key);
    setMessage(`${titleOf(key)} moved to position ${at + 1} of ${order.length}.`);
  }

  function onPointerDown(e: PointerEvent<HTMLButtonElement>, key: K) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { key, y: e.clientY };
  }

  function onPointerMove(e: PointerEvent<HTMLButtonElement>) {
    const y = e.clientY;
    if (!drag) {
      const p = press.current;
      if (!p || Math.abs(y - p.y) < DRAG_THRESHOLD) return;
      holdInPlace(p.key);
      // Folding makes the page shorter; keep its height so it can stay scrolled where it was.
      setDrag({ key: p.key, order: keys, height: root.current?.offsetHeight ?? 0 });
      onPreview(keys);
      return;
    }
    // The dragged section goes after every other section whose middle is above the pointer.
    const others = drag.order.filter((k) => k !== drag.key);
    const index = others.filter((k) => {
      const r = blocks.current.get(k)?.getBoundingClientRect();
      return r && y > r.top + r.height / 2;
    }).length;
    const order = [...others.slice(0, index), drag.key, ...others.slice(index)];
    if (order.join() !== drag.order.join()) {
      setDrag({ ...drag, order });
      onPreview(order);
    }
    if (y < 90) window.scrollBy(0, -12);
    else if (y > window.innerHeight - 50) window.scrollBy(0, 12);
  }

  function end(keep: boolean) {
    press.current = null;
    if (!drag) return;
    holdInPlace(drag.key);
    setDrag(null);
    onPreview(null);
    if (keep) commit(drag.order, drag.key);
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, key: K) {
    if (drag) {
      if (e.key === "Escape") end(false);
      return;
    }
    const from = keys.indexOf(key);
    const to = { ArrowUp: from - 1, ArrowDown: from + 1, Home: 0, End: keys.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to < 0 || to >= keys.length || to === from) return;
    refocus.current = key;
    commit(move(keys, from, to), key);
  }

  const toggle = (key: string) =>
    setFolded((f) => {
      const next = new Set(f);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const all = [...pinned.map((s) => s.key), ...keys];
  const allFolded = all.every((k) => folded.has(k));

  const shown = drag ? drag.order.map((k) => sections.find((s) => s.key === k)!) : sections;

  function block(s: SectionBlock, movable: boolean) {
    const open = !dragging && !folded.has(s.key);
    const lifted = drag?.key === s.key;
    return (
      <section
        key={s.key}
        ref={(el) => {
          if (el) blocks.current.set(s.key, el);
          else blocks.current.delete(s.key);
        }}
        aria-labelledby={`pick-${s.key}`}
        className={cx(lifted && "relative z-[1] -mx-2 rounded-control bg-sheet px-2 pt-1.5 shadow-paper")}
      >
        <div className={cx("flex items-center gap-1 border-b-2 border-ink pb-1.5", open && "mb-2")}>
          {movable ? (
            <button
              type="button"
              ref={(el) => {
                if (el) handles.current.set(s.key, el);
                else handles.current.delete(s.key);
              }}
              aria-label={`Move ${s.title}`}
              aria-describedby={hint}
              onPointerDown={(e) => onPointerDown(e, s.key as K)}
              onPointerMove={onPointerMove}
              onPointerUp={() => end(true)}
              onPointerCancel={() => end(false)}
              onKeyDown={(e) => onKeyDown(e, s.key as K)}
              className={cx(
                "-ml-1.5 grid size-7 shrink-0 touch-none place-items-center rounded-control text-ink-3 hover:bg-ink/[0.05] hover:text-ink",
                lifted ? "cursor-grabbing text-ink" : "cursor-grab",
              )}
            >
              <GripVertical className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <span className="-ml-1.5 size-7 shrink-0" aria-hidden="true" />
          )}
          <h3 id={`pick-${s.key}`} className="min-w-0 flex-1">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? `pick-${s.key}-body` : undefined}
              onClick={() => toggle(s.key)}
              className="flex w-full items-baseline gap-2 rounded-control text-left font-semibold"
            >
              <ChevronDown
                aria-hidden="true"
                className={cx("size-4 shrink-0 self-center text-ink-2 transition-transform", !open && "-rotate-90")}
              />
              {s.title}
              {s.count !== undefined && <span className="text-sm font-medium text-ink-3 tnum">{s.count}</span>}
              {s.aside && <span className="ml-auto text-xs font-normal text-ink-3">{s.aside}</span>}
            </button>
          </h3>
        </div>
        {open && <div id={`pick-${s.key}-body`}>{s.content}</div>}
      </section>
    );
  }

  return (
    <div ref={root} style={drag ? { minHeight: drag.height } : undefined}>
      <p id={hint} className="sr-only">
        Drag, or use the up and down arrow keys, to change where this section prints.
      </p>
      <p aria-live="polite" className="sr-only">
        {message}
      </p>

      {pinned.length > 0 && <div className={cx("grid", dragging ? "gap-2" : "gap-7")}>{pinned.map((s) => block(s, false))}</div>}

      {sections.length > 0 && (
        <>
          <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2", pinned.length ? "mt-9 mb-3" : "mb-3")}>
            <p className="mr-auto">
              Sections print in this order. Drag <GripVertical className="inline size-3.5 align-[-2px]" aria-hidden="true" />
              <span className="sr-only">the handle</span> to move one.
            </p>
            {toolbar}
            <button
              type="button"
              className="font-semibold text-pen underline-offset-4 hover:underline"
              onClick={() => setFolded(allFolded ? new Set() : new Set(all))}
            >
              {allFolded ? "Unfold all" : "Fold all"}
            </button>
          </div>
          <div className={cx("grid", dragging ? "gap-2" : "gap-7")}>{shown.map((s) => block(s, true))}</div>
        </>
      )}
    </div>
  );
}
