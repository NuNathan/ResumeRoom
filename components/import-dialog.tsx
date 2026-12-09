"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Check, FileUp, LoaderCircle } from "lucide-react";
import { KINDS, LIBRARY_ORDER, itemTitle } from "@/lib/kinds";
import { addItems, errorMessage, updateProfile, useApp } from "@/lib/store";
import { formatRange, plural, uid } from "@/lib/format";
import type { Contact, Line } from "@/lib/import/parse";
import type { Item, Profile } from "@/lib/types";
import { Button, Dialog, IconButton, cx, toast } from "./ui";

type Step = "choose" | "reading" | "review";
type Found = { item: Item; dupe: boolean };
type Detail = { key: "name" | "headline" | "email" | "phone" | "location"; label: string; value: string };

const READ_STEPS = ["Reading the file", "Finding sections", "Pulling out jobs, projects and skills", "Checking against your library"];

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Resume import. Everything happens in the browser with rules, not a model: pdf.js or
 * mammoth reads the file, lib/import/parse.ts finds sections and entries, and the person
 * checks the result before anything is saved.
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

const key = (item: Item) => `${item.kind}:${itemTitle(item).toLowerCase()}`;

/** Swaps the two halves of a title the parser may have put the wrong way round. */
function swapped(item: Item): Item {
  if (item.kind === "experience" || item.kind === "volunteering") return { ...item, role: item.org, org: item.role };
  if (item.kind === "education") return { ...item, degree: item.school, school: item.degree };
  return item;
}

const SWAP_LABEL: Partial<Record<Item["kind"], string>> = {
  experience: "Swap role and company",
  volunteering: "Swap role and organization",
  education: "Swap degree and school",
};

function detailsToFill(profile: Profile, contact: Contact): Detail[] {
  const out: Detail[] = [];
  if (contact.name && !profile.name.trim()) out.push({ key: "name", label: "Name", value: contact.name });
  if (contact.headline && !profile.headline.trim()) out.push({ key: "headline", label: "Headline", value: contact.headline });
  if (contact.email && !profile.email.trim()) out.push({ key: "email", label: "Email", value: contact.email });
  if (contact.phone && !profile.phone.trim()) out.push({ key: "phone", label: "Phone", value: contact.phone });
  if (contact.location && profile.addresses.length === 0) out.push({ key: "location", label: "Address", value: contact.location });
  return out;
}

function ImportFlow({ existing, onDone }: { existing: Item[]; onDone: () => void }) {
  const { profile } = useApp();
  const [step, setStep] = useState<Step>("choose");
  const [source, setSource] = useState("");
  const [mode, setMode] = useState<"file" | "text">("file");
  const [pasted, setPasted] = useState("");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [found, setFound] = useState<Found[]>([]);
  const [details, setDetails] = useState<Detail[]>([]);
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [accept, setAccept] = useState(".pdf,.docx,.txt");
  const run = useRef(0);

  useEffect(() => {
    // Warm the reader while they pick a file; it's the heavy part (pdf.js).
    void import("@/lib/import/extract").then((m) => setAccept(m.ACCEPT));
  }, []);

  async function read(name: string, load: () => Promise<Line[]>) {
    const id = ++run.current;
    const live = () => run.current === id;
    setSource(name);
    setError(undefined);
    setStep("reading");
    setProgress(0);
    try {
      const [lines, parse] = await Promise.all([load(), import("@/lib/import/parse"), pause(350)]);
      if (!live()) return;
      setProgress(1);
      await pause(250);
      const label = name === "pasted text" ? "Imported summary" : `Summary from ${name.replace(/\.[^.]+$/, "")}`;
      const { items, contact } = parse.parseResume(lines, label);
      if (!live()) return;
      setProgress(2);
      await pause(300);
      const have = new Set(existing.map(key));
      const rows = items.map((item) => ({ item, dupe: have.has(key(item)) }));
      // A name with nothing else found is a guess at the first line of any text: don't offer it.
      const credible = items.length > 0 || !!(contact.email || contact.phone || contact.location);
      const fill = credible ? detailsToFill(profile, contact) : [];
      if (!live()) return;
      setProgress(4);
      await pause(200);
      if (!live()) return;
      setFound(rows);
      setDetails(fill);
      setKeep(new Set([...rows.filter((r) => !r.dupe).map((r) => r.item.id), ...fill.map((d) => `detail:${d.key}`)]));
      setStep("review");
    } catch (e) {
      if (!live()) return;
      const { ImportError } = await import("@/lib/import/extract");
      setError(e instanceof ImportError ? e.message : "Something went wrong reading that file. Try pasting the text instead.");
      if (!(e instanceof ImportError)) console.error(e);
      setStep("choose");
    }
  }

  function onFile(file?: File) {
    if (!file) return;
    void read(file.name, async () => (await import("@/lib/import/extract")).linesFromFile(file));
  }

  function onPaste() {
    const text = pasted;
    void read("pasted text", async () => (await import("@/lib/import/parse")).linesFromText(text));
  }

  if (step === "choose")
    return (
      <div>
        <div role="tablist" aria-label="Import from" className="mb-4 inline-flex rounded-control bg-desk p-1 text-sm">
          {(["file", "text"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(undefined);
              }}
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
              <span className="mt-1 text-sm text-ink-2">PDF, Word (.docx) or plain text, up to 10 MB</span>
              <input
                type="file"
                accept={accept}
                className="sr-only"
                onChange={(e) => {
                  onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {error && (
              <p role="alert" className="mt-3 text-sm text-red">
                {error}
              </p>
            )}
            <p className="mt-4 text-sm text-ink-2">
              Your file is read on this device and never uploaded. Have several old resumes? Import each one. We flag
              anything already in your library so you don&apos;t get duplicates.
            </p>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pasted.trim()) onPaste();
            }}
          >
            <label htmlFor="paste" className="sr-only">
              Resume text
            </label>
            <textarea
              id="paste"
              rows={10}
              className="field text-sm"
              placeholder="Paste the text of a resume or a LinkedIn profile"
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
            className="h-full rounded-full bg-pen transition-[width] duration-300 ease-out"
            style={{ width: `${(progress / READ_STEPS.length) * 100}%` }}
          />
        </div>
        <ol className="mt-6 grid gap-3">
          {READ_STEPS.map((s, i) => {
            const done = progress > i;
            const active = progress === i;
            return (
              <li key={s} className={cx("flex items-center gap-3 text-sm", done || active ? "text-ink" : "text-ink-3")}>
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
        <div className="mt-6 flex justify-end">
          <Button
            onClick={() => {
              run.current++;
              setStep("choose");
            }}
          >
            Cancel
          </Button>
        </div>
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
  const swap = (id: string) => {
    const have = new Set(existing.map(key));
    setFound((rows) =>
      rows.map((r) => {
        if (r.item.id !== id) return r;
        const item = swapped(r.item);
        return { item, dupe: have.has(key(item)) };
      }),
    );
  };

  const chosenItems = found.filter((f) => keep.has(f.item.id));
  const chosenDetails = details.filter((d) => keep.has(`detail:${d.key}`));
  const dupes = found.filter((f) => f.dupe).length;

  async function add() {
    setSaving(true);
    try {
      if (chosenDetails.length) {
        const get = (k: Detail["key"]) => chosenDetails.find((d) => d.key === k)?.value;
        const location = get("location");
        await updateProfile(
          {
            ...profile,
            name: profile.name || get("name") || "",
            headline: profile.headline || get("headline") || "",
            email: profile.email || get("email") || "",
            phone: profile.phone || get("phone") || "",
            addresses: location && !profile.addresses.length ? [{ id: uid("a"), label: "", text: location }] : profile.addresses,
          },
          new Set(profile.addresses.map((a) => a.id)),
        );
      }
      if (chosenItems.length) await addItems(chosenItems.map(({ item }) => ({ ...item, id: uid("i"), createdAt: Date.now() }) as Item));
      toast(
        chosenItems.length
          ? `Added ${plural(chosenItems.length, "item")} to your library`
          : "Filled in your details",
      );
      onDone();
    } catch (e) {
      toast(errorMessage(e, "Couldn't add them. Check your connection and try again."));
      setSaving(false);
    }
  }

  if (!found.length && !details.length)
    return (
      <div>
        <p className="font-semibold">We couldn&apos;t find anything to import in {source}.</p>
        <p className="mt-2 text-ink-2">
          We look for headings like Experience, Education and Skills. If your resume uses a design with text in images or
          unusual headings, try copying its text and pasting it here instead.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button
            onClick={() => {
              setMode("text");
              setStep("choose");
            }}
          >
            Paste text instead
          </Button>
          <Button variant="primary" onClick={() => setStep("choose")}>
            Try another file
          </Button>
        </div>
      </div>
    );

  return (
    <div>
      <p className="text-ink-2">
        Found {plural(found.length, "item")} in <span className="font-semibold text-ink">{source}</span>.
        {dupes > 0 && ` ${plural(dupes, "is", "are")} already in your library, so we left ${dupes === 1 ? "it" : "them"} unticked.`}{" "}
        Check them over: you can edit anything after it&apos;s added.
      </p>
      <div className="mt-5 grid gap-5">
        {details.length > 0 && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold text-ink-2">Your details</legend>
            <ul className="divide-y divide-rule rounded-control border border-rule">
              {details.map((d) => (
                <li key={d.key}>
                  <label className="flex cursor-pointer items-start gap-3 px-3.5 py-2.5 hover:bg-desk/40">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-pen"
                      checked={keep.has(`detail:${d.key}`)}
                      onChange={() => toggle(`detail:${d.key}`)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-ink-2">{d.label}</span>
                      <span className="block font-medium break-words">{d.value}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-sm text-ink-2">These fill in empty fields only. Nothing you&apos;ve already set changes.</p>
          </fieldset>
        )}
        {groups.map((g) =>
          g.kind === "skill" ? (
            <fieldset key={g.kind}>
              <legend className="mb-1.5 text-sm font-semibold text-ink-2">{KINDS[g.kind].label}</legend>
              <div className="flex flex-wrap gap-1.5">
                {g.rows.map(({ item, dupe }) => (
                  <label
                    key={item.id}
                    title={dupe ? "Already in your library" : undefined}
                    className={cx(
                      "flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm has-focus-visible:outline-2 has-focus-visible:outline-pen",
                      keep.has(item.id) ? "border-pen bg-pen-wash text-ink" : "border-rule-strong text-ink-2",
                    )}
                  >
                    <input type="checkbox" className="sr-only" checked={keep.has(item.id)} onChange={() => toggle(item.id)} />
                    {keep.has(item.id) && <Check className="size-3.5 text-pen" aria-hidden="true" />}
                    {itemTitle(item)}
                    {dupe && <span className="text-xs text-ink-3">(have it)</span>}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <fieldset key={g.kind}>
              <legend className="mb-1.5 text-sm font-semibold text-ink-2">{KINDS[g.kind].label}</legend>
              <ul className="divide-y divide-rule rounded-control border border-rule">
                {g.rows.map(({ item, dupe }) => (
                  <li key={item.id} className="flex items-start gap-1 pr-1.5 hover:bg-desk/40">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 py-2.5 pl-3.5">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-pen"
                        checked={keep.has(item.id)}
                        onChange={() => toggle(item.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <Title item={item} />
                        <Meta item={item} />
                      </span>
                    </label>
                    {dupe && (
                      <span className="mt-2.5 shrink-0 rounded bg-desk px-2 py-0.5 text-xs text-ink-2">Already in library</span>
                    )}
                    {SWAP_LABEL[item.kind] && (
                      <IconButton label={SWAP_LABEL[item.kind]!} className="mt-1 shrink-0" onClick={() => swap(item.id)}>
                        <ArrowLeftRight className="size-4" aria-hidden="true" />
                      </IconButton>
                    )}
                  </li>
                ))}
              </ul>
            </fieldset>
          ),
        )}
      </div>
      <div className="sticky -bottom-6 -mx-6 -mb-6 mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-rule bg-sheet px-6 py-3.5">
        <Button onClick={() => setStep("choose")}>Import another</Button>
        <Button variant="primary" disabled={saving || (!chosenItems.length && !chosenDetails.length)} onClick={add}>
          {saving
            ? "Adding…"
            : chosenItems.length
              ? `Add ${plural(chosenItems.length, "item")}`
              : chosenDetails.length
                ? "Fill in my details"
                : "Choose items to add"}
        </Button>
      </div>
    </div>
  );
}

/** The two halves of a title shown apart, so a role and company read the wrong way round stand out. */
function Title({ item }: { item: Item }) {
  const pair =
    item.kind === "experience" || item.kind === "volunteering"
      ? [item.role, item.org]
      : item.kind === "education"
        ? [item.degree, item.school]
        : null;
  if (!pair) return <span className="block font-medium">{itemTitle(item)}</span>;
  return (
    <span className="block">
      <span className="font-medium">{pair[0] || "Untitled"}</span>
      {pair[1] && <span className="text-ink-2"> · {pair[1]}</span>}
    </span>
  );
}

function Meta({ item }: { item: Item }) {
  const parts: string[] = [];
  if ("start" in item || "end" in item) {
    const range = formatRange("start" in item ? item.start : undefined, "end" in item ? item.end : undefined);
    if (range) parts.push(range);
  }
  if ("location" in item && item.location) parts.push(item.location);
  if (item.kind === "project" && item.subtitle) parts.push(item.subtitle);
  if ((item.kind === "certification" || item.kind === "achievement") && item.issuer) parts.push(item.issuer);
  if (item.kind === "certification" || item.kind === "achievement") {
    if (item.date) parts.push(formatRange(item.date));
  }
  if (item.kind === "link") parts.push(item.url.replace(/^https?:\/\//, ""));
  if ("bullets" in item && item.bullets.length) parts.push(plural(item.bullets.length, "line"));
  if (item.kind === "summary") parts.push(item.text.length > 90 ? `${item.text.slice(0, 90)}…` : item.text);
  if (!parts.length) return null;
  return <span className="block truncate text-sm text-ink-2 tnum">{parts.join(" · ")}</span>;
}
