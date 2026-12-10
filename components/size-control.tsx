"use client";

import { useEffect, useId, useRef, useState } from "react";
import { DEFAULT_SIZE, MANUAL_RANGE, cleanSize, sameSize, type SheetSize, type SizeKey } from "@/lib/size";
import { cx } from "./ui";

const SLIDERS: { key: SizeKey; label: string }[] = [
  { key: "font", label: "Text size" },
  { key: "spacing", label: "Line spacing" },
  { key: "margin", label: "Margins" },
];

const percent = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The resume's size: fitted to its pages, or set by hand. Moving a slider turns fitting off,
 * so what you set stays. `shown` is the size on the page now, fitted or not.
 */
export function SizeControl({
  autoFit,
  shown,
  onChange,
  onPreview,
}: {
  autoFit: boolean;
  shown: SheetSize;
  /** Save a change. */
  onChange: (patch: { autoFit?: boolean; size?: SheetSize }) => void;
  /** A size to show while a slider moves, before it's saved; null when it's saved. */
  onPreview: (size: SheetSize | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  // While a slider moves, the page follows at once and the save waits for it to settle.
  const [draft, setDraft] = useState<SheetSize | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useRef(onChange);
  const preview = useRef(onPreview);
  useEffect(() => {
    save.current = onChange;
    preview.current = onPreview;
  });
  const pending = useRef<SheetSize | null>(null);
  const flush = () => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    save.current({ autoFit: false, size: pending.current });
    pending.current = null;
    preview.current(null);
    setDraft(null);
  };
  // Leaving mid-slide still saves it.
  useEffect(() => () => flush(), []);
  const value = draft ?? shown;

  function slide(key: SizeKey, n: number) {
    const next = cleanSize({ ...value, [key]: n });
    setDraft(next);
    preview.current(next);
    pending.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 350);
  }

  const designed = sameSize(value, DEFAULT_SIZE);
  return (
    <div className="flex basis-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-ink-2">Size</span>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-pen"
            checked={autoFit && !draft}
            onChange={(e) => save.current({ autoFit: e.target.checked })}
          />
          Fit to the pages
        </label>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen((o) => !o)}
          className="font-semibold text-ink-2 underline decoration-dotted underline-offset-4 hover:text-ink"
        >
          {open ? "Hide" : "Adjust"}
        </button>
        {!open && (
          <span className="text-ink-2">
            Text {percent(value.font)} · Spacing {percent(value.spacing)} · Margins {percent(value.margin)}
          </span>
        )}
      </div>
      {open && (
        <div id={panel} className="grid gap-2 rounded-control bg-desk-2 p-3">
          <p className="text-ink-2">
            {autoFit && !draft
              ? "Fitting nudges these a little so the pages end full. Move one to set it yourself; that turns fitting off."
              : "Set by hand. Tick “Fit to the pages” to let it fit them again."}
          </p>
          {SLIDERS.map(({ key, label }) => {
            const [lo, hi] = MANUAL_RANGE[key];
            return (
              <label key={key} className="grid grid-cols-[6.5rem_minmax(0,1fr)_3rem] items-center gap-3">
                <span>{label}</span>
                <input
                  type="range"
                  min={lo}
                  max={hi}
                  step={0.01}
                  value={value[key]}
                  onChange={(e) => slide(key, Number(e.target.value))}
                  className="w-full accent-pen"
                />
                <span className="text-right tabular-nums text-ink-2">{percent(value[key])}</span>
              </label>
            );
          })}
          <div>
            <button
              type="button"
              disabled={designed && !autoFit}
              onClick={() => save.current({ autoFit: false, size: DEFAULT_SIZE })}
              className={cx(
                "font-semibold text-ink-2 underline decoration-dotted underline-offset-4 hover:text-ink",
                "disabled:cursor-default disabled:no-underline disabled:opacity-50",
              )}
            >
              Reset to the style as designed
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
