"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { baselinePicks, copyPicks } from "@/lib/pick";
import { createResume, errorMessage } from "@/lib/store";
import { useApp } from "./app-shell";
import { Dialog, Field, cx, toast } from "./ui";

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
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function go(mode: "ai" | "manual" | "blank") {
    if (busy) return;
    if (!role.trim()) return setError("Add the job title you're applying for.");
    // Every new resume is laid out like your default one; "Choose myself" also starts with its picks.
    const layout = base ? { template: base.template, paper: base.paper, sections: base.sections } : {};
    const picks = mode !== "manual" ? {} : { picks: base ? copyPicks(items, base.picks) : baselinePicks(items) };
    const start = { ...layout, ...picks };
    setBusy(true);
    try {
      const id = await createResume({
        title: company.trim() ? `${company.trim()}, ${role.trim()}` : role.trim(),
        target: { role: role.trim(), company: company.trim(), posting },
        ...start,
      });
      router.push(mode === "ai" ? `/resumes/${id}?pick=ai` : `/resumes/${id}`);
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
        label="Job post"
        hint="Paste the description. AI uses it to pick what matches; you can also read it while you choose."
        className="col-span-2"
      >
        {(p) => <textarea {...p} rows={6} className="field text-sm" value={posting} onChange={(e) => setPosting(e.target.value)} />}
      </Field>

      <div className="col-span-2 mt-1 grid gap-3 sm:grid-cols-2">
        <Choice
          by="ai"
          title="Let AI choose"
          body={posting.trim() ? "Picks what matches the job post and fits it on one page." : "Works best with the job post pasted above."}
          onClick={() => go("ai")}
          primary
        />
        <Choice
          by="you"
          title="Choose myself"
          body={
            base
              ? `Starts from your default resume, “${base.title}”: its picks, style and section order. Change anything.`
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
