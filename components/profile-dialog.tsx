"use client";

import { useState } from "react";
import { errorMessage, updateProfile, useApp } from "@/lib/store";
import { plural } from "@/lib/format";
import type { Profile } from "@/lib/types";
import { ResumeImpact } from "./resume-impact";
import { Button, Dialog, Field, toast } from "./ui";

type TextKey = "name" | "email" | "phone";

const FIELDS: { key: TextKey; label: string; type?: string; auto?: string; half?: boolean; hint?: string }[] = [
  { key: "name", label: "Full name", auto: "name" },
  { key: "email", label: "Email", type: "email", auto: "email", half: true },
  { key: "phone", label: "Phone", type: "tel", auto: "tel", half: true },
];

export function ProfileDialog({ open, onClose, profile }: { open: boolean; onClose: () => void; profile: Profile }) {
  return (
    <Dialog open={open} onClose={onClose} width="40rem" title="Your details" description="These go at the top of every resume.">
      {open && <ProfileForm profile={profile} onDone={onClose} />}
    </Dialog>
  );
}

function ProfileForm({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const [draft, setDraft] = useState(profile);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { resumes } = useApp();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.name.trim()) return setError("Add your name. It's the first line of every resume.");
    setSaving(true);
    try {
      await updateProfile(draft);
      toast(resumes.length ? `Saved and updated ${plural(resumes.length, "resume")}` : "Saved your details");
      onDone();
    } catch (err) {
      toast(errorMessage(err, "Couldn't save your details. Check your connection and try again."));
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={save} className="grid grid-cols-2 gap-x-4 gap-y-5">
      {resumes.length > 0 && (
        <div className="col-span-2">
          <ResumeImpact resumes={resumes}>
            {resumes.length === 1
              ? "Your saved resume prints these details, so saving changes updates it too."
              : `All ${resumes.length} of your saved resumes print these details, so saving changes updates every one of them.`}
          </ResumeImpact>
        </div>
      )}
      {FIELDS.map((f) => (
        <Field
          key={f.key}
          label={f.label}
          hint={f.hint}
          error={f.key === "name" ? error : undefined}
          className={f.half ? "col-span-2 sm:col-span-1" : "col-span-2"}
        >
          {(p) => (
            <input
              {...p}
              type={f.type ?? "text"}
              autoComplete={f.auto}
              className="field"
              value={draft[f.key]}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
            />
          )}
        </Field>
      ))}

      <div className="col-span-2 mt-2 flex justify-end gap-2">
        <Button onClick={onDone}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : resumes.length ? `Save and update ${plural(resumes.length, "resume")}` : "Save details"}
        </Button>
      </div>
    </form>
  );
}
