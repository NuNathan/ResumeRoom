"use client";

import { useState } from "react";
import { ChevronDown, FilePlus2, Trash2, Wand2 } from "lucide-react";
import { PLACEHOLDER, blankLetter, starterLetter, wordCount } from "@/lib/letter";
import { plural } from "@/lib/format";
import type { CoverLetter, Resume } from "@/lib/types";
import { useApp } from "./app-shell";
import { Button, Field, cx, toast } from "./ui";

/**
 * The cover letter for one application, written next to its job post. Each change saves as
 * you type, like the rest of the resume.
 */
export function CoverLetterEditor({ resume, onChange }: { resume: Resume; onChange: (letter: CoverLetter | null) => void }) {
  const letter = resume.letter;
  return (
    <div className="grid gap-6">
      <JobReference resume={resume} />
      {letter ? <LetterForm resume={resume} letter={letter} onChange={onChange} /> : <StartLetter resume={resume} onStart={onChange} />}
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
          No job post saved. Paste it on the Resume tab to keep it next to your letter.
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
    </section>
  );
}

function StartLetter({ resume, onStart }: { resume: Resume; onStart: (letter: CoverLetter) => void }) {
  const state = useApp();
  const others = state.resumes.filter((r) => r.id !== resume.id && r.letter?.body.trim());
  return (
    <div className="rounded-paper border-2 border-dashed border-rule-strong p-6">
      <h3 className="display-semi text-xl">No cover letter yet</h3>
      <p className="mt-1.5 text-sm text-ink-2">
        Write one for this job. It stays with this resume, next to the job post, and downloads in the same style.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => onStart(starterLetter(state, resume))}>
          <Wand2 className="size-4" /> Start from a template
        </Button>
        <Button onClick={() => onStart(blankLetter(resume.target))}>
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
}: {
  resume: Resume;
  letter: CoverLetter;
  onChange: (letter: CoverLetter | null) => void;
}) {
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
      <div className="col-span-2 flex items-end sm:col-span-1 sm:justify-end">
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
    </form>
  );
}
