"use client";

import Link from "next/link";
import { useState } from "react";
import { Copy, Download, FileText, MoreHorizontal, Pin, PinOff, Plus, Search, Trash2, X } from "lucide-react";
import { compose } from "@/lib/compose";
import { downloadLetterPdf, downloadResumePdf, pdfFilename } from "@/lib/download";
import { composeLetter } from "@/lib/letter";
import { plural, relativeTime } from "@/lib/format";
import { resumeMatches } from "@/lib/search";
import { deleteResume, duplicateResume, errorMessage, setDefaultResume } from "@/lib/store";
import type { Resume } from "@/lib/types";
import { useApp } from "./app-shell";
import { NewResumeDialog } from "./new-resume-dialog";
import { ScaledSheet } from "./resume-sheet";
import { Button, IconButton, Menu, toast } from "./ui";

export function ResumesList() {
  const state = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const resumes = state.resumes;
  const searching = query.trim() !== "";
  const shown = searching ? resumes.filter((r) => resumeMatches(r, query)) : resumes;

  return (
    <div className="mx-auto max-w-[90rem] px-4 pt-8 pb-24 sm:px-6 lg:pt-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl sm:text-5xl">Resumes</h1>
          <p className="mt-2 max-w-[60ch] text-lg text-ink-2">
            One for each job you apply to. Each one pulls from your library of{" "}
            {plural(state.items.length, "item")}, so editing the library updates every resume that uses it.
          </p>
        </div>
        <Button variant="primary" size="lg" onClick={() => setOpen(true)}>
          <Plus className="size-4.5" /> New resume
        </Button>
      </header>

      {resumes.length === 0 ? (
        <div className="mt-12 rounded-paper border-2 border-dashed border-rule-strong px-6 py-16 text-center">
          <p className="display-semi text-xl">No resumes yet</p>
          <p className="mx-auto mt-2 max-w-[48ch] text-ink-2">
            {state.items.length
              ? "Start one for a job you're applying to. AI can pick what fits, or you can pick it yourself."
              : "Add a few things to your library first, then start a resume for a job."}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {state.items.length ? (
              <Button variant="primary" onClick={() => setOpen(true)}>
                <Plus className="size-4" /> New resume
              </Button>
            ) : (
              <Link href="/library" className="font-semibold text-pen underline-offset-4 hover:underline">
                Go to your library
              </Link>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
              <label htmlFor="resume-search" className="sr-only">
                Search your resumes
              </label>
              <input
                id="resume-search"
                type="search"
                className="field pl-9"
                placeholder="Search by job title or company"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {searching && shown.length > 0 && (
              <p className="text-sm text-ink-2" aria-live="polite">
                {shown.length} of {plural(resumes.length, "resume")}
              </p>
            )}
          </div>
          {shown.length === 0 ? (
            <div className="mt-8 rounded-paper border-2 border-dashed border-rule-strong px-6 py-16 text-center" aria-live="polite">
              <p className="font-semibold">No resumes match “{query.trim()}”</p>
              <p className="mt-1 text-sm text-ink-2">Try a different job title or company.</p>
              <Button size="sm" className="mt-4" onClick={() => setQuery("")}>
                <X className="size-4" /> Clear search
              </Button>
            </div>
          ) : (
            <ul className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-6 gap-y-10">
              {shown.map((r) => (
                <ResumeTile key={r.id} resume={r} />
              ))}
              {!searching && (
                <li>
                  <button
                    onClick={() => setOpen(true)}
                    className="flex aspect-[8.5/11] w-full flex-col items-center justify-center gap-2 rounded-paper border-2 border-dashed border-rule-strong text-ink-2 transition-colors hover:border-ink-3 hover:bg-sheet/50 hover:text-ink"
                  >
                    <Plus className="size-6" aria-hidden="true" />
                    <span className="font-semibold">New resume</span>
                  </button>
                </li>
              )}
            </ul>
          )}
        </>
      )}

      <NewResumeDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function ResumeTile({ resume }: { resume: Resume }) {
  const state = useApp();
  const doc = compose(state, resume);
  const count = Object.keys(resume.picks).length;
  const target = [resume.target.role, resume.target.company].filter(Boolean).join(" at ");
  const isDefault = state.defaultResumeId === resume.id;

  return (
    <li className="group relative">
      <Link href={`/resumes/${resume.id}`} className="block rounded-paper" aria-label={`Open ${resume.title}`}>
        <div className="transition-transform duration-200 group-hover:-translate-y-1">
          <ScaledSheet doc={doc} template={resume.template} paper={resume.paper} size={resume.size} clip emptyHint="Nothing picked yet" />
        </div>
      </Link>
      <div className="mt-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Link href={`/resumes/${resume.id}`} className="truncate font-semibold underline-offset-4 hover:underline">
              {resume.title}
            </Link>
            {isDefault && (
              <span
                title="New resumes you pick yourself start from this one"
                className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-ink px-1.5 py-px text-xs font-semibold text-white"
              >
                <Pin className="size-3" aria-hidden="true" /> Default
              </span>
            )}
          </div>
          {target && target !== resume.title && <p className="truncate text-sm text-ink-2">For {target}</p>}
          <p className="text-sm text-ink-3">
            {plural(count, "item")}, edited {relativeTime(resume.updatedAt)}
          </p>
          <Link
            href={`/resumes/${resume.id}?tab=letter`}
            className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-pen underline-offset-4 hover:underline"
          >
            <FileText className="size-3.5" aria-hidden="true" />
            {resume.letter ? "Cover letter" : "Add a cover letter"}
            <span className="sr-only"> for {resume.title}</span>
          </Link>
        </div>
        <Menu
          label={`Actions for ${resume.title}`}
          trigger={(p) => (
            <IconButton {...p} label={`More actions for ${resume.title}`}>
              <MoreHorizontal className="size-4.5" />
            </IconButton>
          )}
          items={[
            {
              label: "Download PDF",
              icon: <Download />,
              onSelect: async () => {
                await downloadResumePdf(doc, resume.template, resume.paper, resume.size, pdfFilename(state.profile.name, resume.title));
                toast("Downloaded PDF");
              },
            },
            ...(resume.letter?.body.trim()
              ? [
                  {
                    label: "Download cover letter",
                    icon: <FileText />,
                    onSelect: async () => {
                      const name = pdfFilename(state.profile.name, `${resume.title} cover letter`);
                      await downloadLetterPdf(composeLetter(state, resume), resume.template, resume.paper, name);
                      toast("Downloaded cover letter");
                    },
                  },
                ]
              : []),
            isDefault
              ? {
                  label: "Stop using as default",
                  icon: <PinOff />,
                  onSelect: () =>
                    setDefaultResume(null)
                      .then(() => toast("New resumes will start from your recent work"))
                      .catch((e) => toast(errorMessage(e))),
                }
              : {
                  label: "Use as default for new resumes",
                  icon: <Pin />,
                  onSelect: () =>
                    setDefaultResume(resume.id)
                      .then(() => toast(`New resumes you pick yourself will start from “${resume.title}”`))
                      .catch((e) => toast(errorMessage(e))),
                },
            {
              label: "Duplicate",
              icon: <Copy />,
              onSelect: () =>
                duplicateResume(resume.id)
                  .then(() => toast(`Duplicated “${resume.title}”`))
                  .catch((e) => toast(errorMessage(e, "Couldn't duplicate it. Try again."))),
            },
            "divider",
            {
              label: "Delete",
              icon: <Trash2 />,
              danger: true,
              onSelect: () =>
                deleteResume(resume.id)
                  .then((undo) =>
                    toast(`Deleted “${resume.title}”`, {
                      label: "Undo",
                      run: () => void undo().catch((e) => toast(errorMessage(e, "Couldn't undo. Try again."))),
                    }),
                  )
                  .catch((e) => toast(errorMessage(e, "Couldn't delete it. Try again."))),
            },
          ]}
        />
      </div>
    </li>
  );
}
