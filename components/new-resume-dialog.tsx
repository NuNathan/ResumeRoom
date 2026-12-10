"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { baselinePicks, copyPicks } from "@/lib/pick";
import { createResume, errorMessage, startLetter, startReadJob } from "@/lib/store";
import { showPlans } from "./plans";
import { MAX_PAGES, UNTITLED } from "@/convex/validators";
import { useApp } from "./app-shell";
import { Dialog, Field, Segmented, cx, toast } from "./ui";

export function NewResumeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      width="40rem"
      title="New resume"
      description="Tell us what it's for. You can change any of this later."
    >
      {open && <NewResumeForm />}
    </Dialog>
  );
}

function NewResumeForm() {
  const router = useRouter();
  const { items, resumes, defaultResumeId } = useApp();
  const base = resumes.find((r) => r.id === defaultResumeId);
  const [role, setRole] = useState("");
  const [company, setCompany] = useState("");
  const [posting, setPosting] = useState("");
  const [url, setUrl] = useState("");
  const [pages, setPages] = useState(base?.maxPages ?? 1);
  const [withLetter, setWithLetter] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  /** Write the letter from the picks you start with, while you look them over. */
  async function writeLetter(id: string) {
    try {
      const started = await startLetter(id, "");
      if (started === "plan") showPlans();
      else if (started === "off") toast("AI isn't set up on this server, so there's no letter yet. Start one from the template on the Cover letter tab.");
      else toast("AI is writing your cover letter. It'll be on the Cover letter tab in a minute.");
    } catch (e) {
      toast(errorMessage(e, "Couldn't start writing the cover letter. Try again from the Cover letter tab."));
    }
  }

  async function go(mode: "ai" | "manual" | "blank") {
    if (busy) return;
    // With a link, the job post agent reads the title off the post.
    if (!role.trim() && !url.trim()) return setError("Add the job title you're applying for, or a link to the job post.");
    // Every new resume is laid out like your default one; "Choose myself" also starts with its picks.
    // Style, section order and which contact details show come from the default, however you start.
    const layout = base
      ? { template: base.template, letterTemplate: base.letterTemplate, paper: base.paper, sections: base.sections, hideContact: base.hideContact, size: base.size, autoFit: base.autoFit }
      : {};
    const picks = mode !== "manual" ? {} : { picks: base ? copyPicks(items, base.picks) : baselinePicks(items) };
    const start = { ...layout, maxPages: pages, ...picks };
    // A blank page has nothing to write a letter from.
    const letter = withLetter && mode !== "blank";
    setBusy(true);
    try {
      const id = await createResume({
        title: [company.trim(), role.trim()].filter(Boolean).join(", ") || UNTITLED,
        target: { role: role.trim(), company: company.trim(), posting, ...(url.trim() && { url: url.trim() }) },
        ...start,
      });
      // A link gets read straight away: the post summarized, the company looked up. Letting AI
      // choose, or write the letter, does that itself first.
      if (mode === "manual" && letter) void writeLetter(id);
      else if (url.trim() && mode !== "ai") void startReadJob(id).catch(() => {});
      // Letting AI choose starts on the resume page, with the letter alongside if asked for.
      router.push(mode === "ai" ? `/resumes/${id}?pick=ai${letter ? "&letter=1" : ""}` : `/resumes/${id}`);
    } catch (e) {
      toast(errorMessage(e, "Couldn't create the resume. Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(e) => e.preventDefault()} className="grid grid-cols-2 gap-x-4 gap-y-5">
      <Field label="Job title" error={error} className="col-span-2 sm:col-span-1">
        {(p) => (
          <input {...p} className="field" placeholder="Senior Frontend Engineer" value={role} onChange={(e) => setRole(e.target.value)} />
        )}
      </Field>
      <Field label="Company" className="col-span-2 sm:col-span-1">
        {(p) => <input {...p} className="field" placeholder="Optional" value={company} onChange={(e) => setCompany(e.target.value)} />}
      </Field>
      <Field
        label="Link to the job post"
        hint="AI reads the post, summarizes it and looks up the company. Some job sites block this; then paste the post below."
        className="col-span-2"
      >
        {(p) => (
          <input
            {...p}
            type="url"
            inputMode="url"
            className="field"
            placeholder="https://jobs.example.com/…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        )}
      </Field>
      <Field
        label="Job post"
        hint="Or paste the description. AI uses it to pick what matches; you can also read it while you choose."
        className="col-span-2"
      >
        {(p) => <textarea {...p} rows={5} className="field text-sm" value={posting} onChange={(e) => setPosting(e.target.value)} />}
      </Field>

      <div className="col-span-2 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <Segmented
          label="Pages"
          value={String(pages)}
          options={Array.from({ length: MAX_PAGES }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
          onChange={(n) => setPages(Number(n))}
        />
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-pen" checked={withLetter} onChange={(e) => setWithLetter(e.target.checked)} />
          Also write the cover letter
          <span className="text-ink-2">with AI, from what gets picked</span>
        </label>
      </div>

      <div className="col-span-2 mt-1 grid gap-3 sm:grid-cols-2">
        <Choice
          by="ai"
          title="Let AI choose"
          body={
            posting.trim() || url.trim()
              ? `Reads the job post, looks up the company, then picks what fits on ${pages === 1 ? "one page" : `${pages} pages`}.`
              : "Works best with the job post or its link above."
          }
          onClick={() => go("ai")}
          primary
        />
        <Choice
          by="you"
          title="Choose myself"
          body={
            base
              ? `Starts from your default resume, “${base.title}”: its picks, style, section order and contact details. Change anything.`
              : "Starts with your recent jobs, education, links and core skills picked. Change anything."
          }
          onClick={() => go("manual")}
        />
      </div>
      <p className="col-span-2 -mt-1 text-sm text-ink-2">
        {!base && "Make any resume your default from its menu on the Resumes page. "}
        <button type="button" onClick={() => go("blank")} className="font-semibold text-pen underline-offset-4 hover:underline">
          Start with a blank page instead
        </button>
      </p>
    </form>
  );
}

function Choice({
  by,
  title,
  body,
  onClick,
  primary,
}: {
  by: "ai" | "you";
  title: string;
  body: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="submit"
      onClick={onClick}
      className={cx(
        "group flex flex-col items-start rounded-[8px] border p-4 text-left transition-[border-color,background-color]",
        primary ? "border-ink bg-ink text-white hover:bg-[#252e5c]" : "border-rule-strong bg-sheet hover:border-ink-3",
      )}
    >
      <span className="flex items-center gap-2 font-semibold">
        <span className="swatch" data-by={by} />
        {title}
      </span>
      <span className={cx("mt-1.5 text-sm", primary ? "text-white/75" : "text-ink-2")}>{body}</span>
    </button>
  );
}
