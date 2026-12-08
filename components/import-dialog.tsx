"use client";

import { useEffect, useRef, useState } from "react";
import { Check, FileUp, LoaderCircle } from "lucide-react";
import { KINDS, LIBRARY_ORDER, itemTitle } from "@/lib/kinds";
import { addItems, errorMessage } from "@/lib/store";
import { extractedFromUpload } from "@/lib/seed";
import { formatRange, plural, uid } from "@/lib/format";
import type { Item } from "@/lib/types";
import { Button, Dialog, cx, toast } from "./ui";

type Step = "choose" | "reading" | "review";

const READ_STEPS = [
  "Reading the file",
  "Finding sections",
  "Pulling out jobs, projects and skills",
  "Checking against your library",
];

/**
 * Resume import. Extraction is mocked: it waits, then returns a fixed set of items.
 * Swap `extractedFromUpload()` for the real parser's output.
 */
export function ImportDialog({ open, onClose, existing }: { open: boolean; onClose: () => void; existing: Item[] }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      width="40rem"
      title="Import a resume"
      description="We'll pull out every job, project, skill and link, and you choose what to keep."
    >
      {open && <ImportFlow existing={existing} onDone={onClose} />}
    </Dialog>
  );
}

function ImportFlow({ existing, onDone }: { existing: Item[]; onDone: () => void }) {
  const [step, setStep] = useState<Step>("choose");
  const [source, setSource] = useState("");
  const [mode, setMode] = useState<"file" | "text">("file");
  const [pasted, setPasted] = useState("");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [found, setFound] = useState<{ item: Item; dupe: boolean }[]>([]);
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const [fileError, setFileError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  function start(name: string) {
    setSource(name);
    setStep("reading");
    setProgress(0);
  }

  function onFile(file?: File) {
    if (!file) return;
    if (!/\.(pdf|docx?|txt|rtf)$/i.test(file.name)) {
      setFileError(`${file.name} isn't a PDF, Word or text file. Try one of those.`);
      return;
    }
    setFileError(undefined);
    start(file.name);
  }

  useEffect(() => {
    if (step !== "reading") return;
    const timers = READ_STEPS.map((_, i) => setTimeout(() => setProgress(i + 1), 650 * (i + 1)));
    timers.push(
      setTimeout(() => {
        const titles = new Set(existing.map((i) => `${i.kind}:${itemTitle(i).toLowerCase()}`));
        const items = extractedFromUpload().map((item) => ({
          item,
          dupe: titles.has(`${item.kind}:${itemTitle(item).toLowerCase()}`),
        }));
        setFound(items);
        setKeep(new Set(items.filter((x) => !x.dupe).map((x) => x.item.id)));
        setStep("review");
      }, 650 * READ_STEPS.length + 400),
    );
    return () => timers.forEach(clearTimeout);
  }, [step, existing]);

  if (step === "choose")
    return (
      <div>
        <div role="tablist" aria-label="Import from" className="mb-4 inline-flex rounded-control bg-desk p-1 text-sm">
          {(["file", "text"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cx(
                "rounded-[4px] px-3 py-1.5 font-semibold",
                mode === m ? "bg-sheet text-ink shadow-sm" : "text-ink-2 hover:text-ink",
              )}
            >
              {m === "file" ? "Upload a file" : "Paste text"}
            </button>
          ))}
        </div>

        {mode === "file" ? (
          <>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                onFile(e.dataTransfer.files[0]);
              }}
              className={cx(
                "flex cursor-pointer flex-col items-center rounded-panel border-2 border-dashed px-6 py-12 text-center transition-colors",
                dragging ? "border-pen bg-pen-wash" : "border-rule-strong hover:border-ink-3 hover:bg-desk/50",
              )}
            >
              <FileUp className="size-8 text-ink-2" aria-hidden="true" />
              <span className="mt-3 font-semibold">Drop your resume here, or choose a file</span>
              <span className="mt-1 text-sm text-ink-2">PDF, Word or plain text, up to 10 MB</span>
              <input
                ref={input}
                type="file"
                accept=".pdf,.doc,.docx,.txt,.rtf"
                className="sr-only"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
            {fileError && <p className="mt-3 text-sm text-red">{fileError}</p>}
            <p className="mt-4 text-sm text-ink-2">
              Have several old resumes? Import each one. We flag anything already in your library so you don&apos;t get
              duplicates.
            </p>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pasted.trim()) start("pasted text");
            }}
          >
            <label htmlFor="paste" className="sr-only">
              Resume text
            </label>
            <textarea
              id="paste"
              rows={10}
              className="field text-sm"
              placeholder="Paste the text of a resume, a LinkedIn profile, or a bio"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
            />
            <div className="mt-4 flex justify-end">
              <Button type="submit" variant="primary" disabled={!pasted.trim()}>
                Pull out items
              </Button>
            </div>
          </form>
        )}
      </div>
    );

  if (step === "reading")
    return (
      <div className="py-4" aria-live="polite">
        <p className="font-semibold">
          Reading <span className="text-ink-2">{source}</span>
        </p>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-desk">
          <div
            className="h-full rounded-full bg-pen transition-[width] duration-500 ease-out"
            style={{ width: `${(progress / READ_STEPS.length) * 100}%` }}
          />
        </div>
        <ol className="mt-6 grid gap-3">
          {READ_STEPS.map((s, i) => {
            const done = progress > i;
            const active = progress === i;
            return (
              <li key={s} className={cx("flex items-center gap-3 text-sm", done ? "text-ink" : active ? "text-ink" : "text-ink-3")}>
                <span className="grid size-5 place-items-center">
                  {done ? (
                    <Check className="size-4 text-pen" aria-label="Done" />
                  ) : active ? (
                    <LoaderCircle className="size-4 animate-spin text-ink-2" aria-label="In progress" />
                  ) : (
                    <span className="size-1.5 rounded-full bg-rule-strong" />
                  )}
                </span>
                {s}
              </li>
            );
          })}
        </ol>
      </div>
    );

  const groups = LIBRARY_ORDER.map((k) => ({ kind: k, rows: found.filter((f) => f.item.kind === k) })).filter((g) => g.rows.length);
  const toggle = (id: string) =>
    setKeep((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function add() {
    const items = found
      .filter((f) => keep.has(f.item.id))
      .map(({ item }) => ({ ...item, id: uid("i"), createdAt: Date.now() }) as Item);
    addItems(items)
      .then(() => {
        toast(`Added ${plural(items.length, "item")} to your library`);
        onDone();
      })
      .catch((e) => toast(errorMessage(e, "Couldn't add them. Check your connection and try again.")));
  }

  const dupes = found.filter((f) => f.dupe).length;

  return (
    <div>
      <p className="text-ink-2">
        Found {plural(found.length, "item")} in <span className="font-semibold text-ink">{source}</span>.
        {dupes > 0 && ` ${plural(dupes, "is", "are")} already in your library, so we left ${dupes === 1 ? "it" : "them"} unticked.`}
      </p>
      <div className="mt-5 grid gap-5">
        {groups.map((g) => (
          <fieldset key={g.kind}>
            <legend className="mb-1.5 text-sm font-semibold text-ink-2">{KINDS[g.kind].label}</legend>
            <ul className="divide-y divide-rule rounded-control border border-rule">
              {g.rows.map(({ item, dupe }) => (
                <li key={item.id}>
                  <label className="flex cursor-pointer items-start gap-3 px-3.5 py-2.5 hover:bg-desk/40">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-pen"
                      checked={keep.has(item.id)}
                      onChange={() => toggle(item.id)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{itemTitle(item)}</span>
                      {"start" in item && item.start && (
                        <span className="block text-sm text-ink-2 tnum">{formatRange(item.start, item.end)}</span>
                      )}
                    </span>
                    {dupe && <span className="shrink-0 rounded bg-desk px-2 py-0.5 text-xs text-ink-2">Already in library</span>}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
        <Button onClick={() => setStep("choose")}>Import another</Button>
        <Button variant="primary" disabled={keep.size === 0} onClick={add}>
          {keep.size ? `Add ${plural(keep.size, "item")}` : "Choose items to add"}
        </Button>
      </div>
    </div>
  );
}
