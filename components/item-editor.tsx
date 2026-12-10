"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { KINDS, hasBullets } from "@/lib/kinds";
import { errorMessage, saveItem } from "@/lib/store";
import { plural, uid } from "@/lib/format";
import type { Bullet, Item, ItemKind, Resume } from "@/lib/types";
import { GroupSelect } from "./group-select";
import { ResumeImpact, onResumesText } from "./resume-impact";
import { Button, Dialog, Field, IconButton, cx, toast } from "./ui";

type FieldDef = {
  key: string;
  label: string;
  type?: "text" | "url" | "month" | "textarea" | "group";
  required?: boolean;
  placeholder?: string;
  hint?: string;
  half?: boolean;
};

const FIELDS: Record<ItemKind, FieldDef[]> = {
  experience: [
    { key: "role", label: "Job title", required: true, placeholder: "Senior Frontend Engineer" },
    { key: "org", label: "Company", required: true, half: true },
    { key: "location", label: "Location", half: true, placeholder: "City, or Remote" },
    { key: "start", label: "Started", type: "month", required: true, half: true },
    { key: "end", label: "Ended", type: "month", half: true },
  ],
  volunteering: [
    { key: "role", label: "Role", required: true },
    { key: "org", label: "Organization", required: true, half: true },
    { key: "location", label: "Location", half: true },
    { key: "start", label: "Started", type: "month", required: true, half: true },
    { key: "end", label: "Ended", type: "month", half: true },
  ],
  project: [
    { key: "name", label: "Project name", required: true },
    { key: "subtitle", label: "One-line description", placeholder: "What it is, in a few words" },
    { key: "url", label: "Link", type: "url", placeholder: "https://" },
    { key: "start", label: "Started", type: "month", half: true },
    { key: "end", label: "Ended", type: "month", half: true },
  ],
  education: [
    { key: "degree", label: "Degree or program", required: true, half: true, placeholder: "Bachelor of Science" },
    { key: "major", label: "Major", half: true, placeholder: "Computer Science", hint: "Optional. Prints after the degree: “Bachelor of Science in Computer Science”." },
    { key: "school", label: "School", required: true, half: true },
    { key: "location", label: "Location", half: true },
    { key: "start", label: "Started", type: "month", half: true },
    { key: "end", label: "Finished", type: "month", half: true },
  ],
  skill: [
    { key: "name", label: "Skill", required: true, half: true },
    { key: "group", label: "Group", type: "group", required: true, half: true, hint: "Skills are listed under their group on the resume." },
  ],
  link: [
    { key: "label", label: "Label", required: true, placeholder: "Portfolio" },
    { key: "url", label: "URL", type: "url", required: true, placeholder: "https://" },
  ],
  certification: [
    { key: "name", label: "Certification", required: true },
    { key: "issuer", label: "Issued by", required: true, half: true },
    { key: "date", label: "Date", type: "month", half: true },
    { key: "url", label: "Credential link", type: "url" },
  ],
  achievement: [
    { key: "title", label: "Title", required: true, placeholder: "Speaker, ReactConf" },
    { key: "issuer", label: "From or published in", half: true },
    { key: "date", label: "Date", type: "month", half: true },
    { key: "detail", label: "One-line detail", type: "textarea" },
  ],
  summary: [
    { key: "label", label: "Name this version", required: true, placeholder: "Design systems roles", hint: "Only you see this name." },
    { key: "text", label: "Summary", type: "textarea", required: true, hint: "Two or three sentences reads best." },
  ],
};

const HAS_CURRENT = new Set<ItemKind>(["experience", "volunteering", "project", "education"]);
const BULLET_KINDS = new Set<ItemKind>(["experience", "volunteering", "project", "education"]);

export function blankItem(kind: ItemKind): Item {
  const base = { id: uid("i"), tags: [], createdAt: Date.now() };
  switch (kind) {
    case "experience":
    case "volunteering":
      return { ...base, kind, role: "", org: "", location: "", start: "", end: "", bullets: [] } as Item;
    case "project":
      return { ...base, kind, name: "", subtitle: "", url: "", start: "", end: "", bullets: [] };
    case "education":
      return { ...base, kind, school: "", degree: "", major: "", location: "", start: "", end: "", bullets: [] };
    case "skill":
      return { ...base, kind, name: "", group: "Tools" };
    case "link":
      return { ...base, kind, label: "", url: "" };
    case "certification":
      return { ...base, kind, name: "", issuer: "", date: "" };
    case "achievement":
      return { ...base, kind, title: "", issuer: "", date: "", detail: "" };
    case "summary":
      return { ...base, kind, label: "", text: "" };
  }
}

type Draft = Record<string, unknown> & { bullets?: Bullet[]; tags: string[]; kind: ItemKind; id: string };

export function ItemEditor({
  item,
  isNew,
  groups,
  usedOn,
  onClose,
}: {
  item: Item | null;
  isNew: boolean;
  groups: string[];
  /** Saved resumes that pick this item. Saving changes all of them. */
  usedOn: Resume[];
  onClose: () => void;
}) {
  return (
    <Dialog
      open={!!item}
      onClose={onClose}
      variant="drawer"
      width="38rem"
      title={item ? (isNew ? `Add ${KINDS[item.kind].noun}` : `Edit ${KINDS[item.kind].noun}`) : ""}
      description={item && isNew ? "Add everything now. You choose what goes on each resume later." : undefined}
    >
      {item && <EditorForm key={item.id} item={item} isNew={isNew} groups={groups} usedOn={usedOn} onDone={onClose} />}
    </Dialog>
  );
}

function EditorForm({
  item,
  isNew,
  groups,
  usedOn,
  onDone,
}: {
  item: Item;
  isNew: boolean;
  groups: string[];
  usedOn: Resume[];
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => structuredClone(item) as unknown as Draft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const affected = isNew ? [] : usedOn;
  const [tagText, setTagText] = useState(item.tags.join(", "));
  const kind = item.kind;
  const fields = FIELDS[kind];
  const current = HAS_CURRENT.has(kind) && draft.end === null;

  const set = (key: string, value: unknown) => setDraft((d) => ({ ...d, [key]: value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    for (const f of fields) {
      if (f.key === "end" && current) continue;
      if (f.required && !String(draft[f.key] ?? "").trim()) next[f.key] = `Add the ${f.label.toLowerCase()}.`;
      if (f.type === "url" && draft[f.key] && !/^https?:\/\/\S+\.\S+/.test(String(draft[f.key])))
        next[f.key] = "Enter a full link starting with https://";
    }
    const s = draft.start as string | undefined;
    const en = draft.end as string | null | undefined;
    if (s && en && en < s) next.end = "The end date is before the start date.";
    setErrors(next);
    if (Object.keys(next).length) return;

    const clean: Draft = {
      ...draft,
      tags: tagText
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    };
    if (clean.bullets) clean.bullets = clean.bullets.filter((b) => b.text.trim());
    for (const k of Object.keys(clean)) if (clean[k] === "" && k !== "end") delete clean[k];
    if (clean.end === "") clean.end = undefined;
    setSaving(true);
    try {
      await saveItem(clean as unknown as Item, isNew ? undefined : item);
      toast(
        isNew
          ? `Added to ${KINDS[kind].label.toLowerCase()}`
          : affected.length
            ? `Saved and updated ${plural(affected.length, "resume")}`
            : "Saved changes",
      );
      onDone();
    } catch (err) {
      toast(errorMessage(err, "Couldn't save. Check your connection and try again."));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-full flex-col">
      <div className="grid flex-1 grid-cols-2 content-start gap-x-4 gap-y-5">
        {affected.length > 0 && (
          <div className="col-span-2">
            <ResumeImpact resumes={affected}>
              {onResumesText(affected)} Your changes will show up on {affected.length === 1 ? "it" : "all of them"} as soon as
              you save.
            </ResumeImpact>
          </div>
        )}
        {fields.map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint} error={errors[f.key]} className={f.half ? "col-span-2 sm:col-span-1" : "col-span-2"}>
            {(p) => {
              const value = (draft[f.key] as string | null | undefined) ?? "";
              if (f.type === "textarea")
                return <textarea {...p} rows={4} className="field" value={value} onChange={(e) => set(f.key, e.target.value)} />;
              if (f.type === "group")
                return <GroupSelect {...p} value={value} groups={groups} onChange={(g) => set(f.key, g)} />;
              return (
                <input
                  {...p}
                  type={f.type === "month" ? "month" : f.type === "url" ? "url" : "text"}
                  className={cx("field", f.key === "end" && current && "opacity-50")}
                  disabled={f.key === "end" && current}
                  placeholder={f.placeholder}
                  value={f.key === "end" && current ? "" : value}
                  onChange={(e) => set(f.key, e.target.value)}
                />
              );
            }}
          </Field>
        ))}

        {HAS_CURRENT.has(kind) && (
          <label className="col-span-2 -mt-2 flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-pen"
              checked={current}
              onChange={(e) => set("end", e.target.checked ? null : "")}
            />
            {kind === "education" ? "I'm still studying here" : kind === "project" ? "I'm still working on this" : "I'm still here"}
          </label>
        )}

        {BULLET_KINDS.has(kind) && hasBullets(item) && (
          <BulletsEditor bullets={draft.bullets ?? []} onChange={(b) => set("bullets", b)} kind={kind} />
        )}

        <Field
          label="Keywords"
          hint="Comma separated. AI uses these to match this to job posts."
          className="col-span-2"
        >
          {(p) => (
            <input {...p} className="field" value={tagText} placeholder="react, accessibility, leadership" onChange={(e) => setTagText(e.target.value)} />
          )}
        </Field>
      </div>

      <div className="sticky bottom-0 -mx-6 mt-8 -mb-6 flex justify-end gap-2 border-t border-rule bg-sheet px-6 py-4">
        <Button onClick={onDone}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving
            ? "Saving…"
            : isNew
              ? `Add ${KINDS[kind].noun}`
              : affected.length
                ? `Save and update ${plural(affected.length, "resume")}`
                : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

function BulletsEditor({ bullets, onChange, kind }: { bullets: Bullet[]; onChange: (b: Bullet[]) => void; kind: ItemKind }) {
  const update = (i: number, text: string) => onChange(bullets.map((b, j) => (j === i ? { ...b, text } : b)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...bullets];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  const add = () => onChange([...bullets, { id: uid("b"), text: "" }]);

  return (
    <fieldset className="col-span-2">
      <legend className="text-sm font-semibold">
        {kind === "education" ? "Details" : "What you did"}
      </legend>
      <p className="mt-1 text-sm text-ink-2">
        One accomplishment per line. Add all of them; each resume uses only the ones you pick.
      </p>
      <ol className="mt-3 grid gap-2">
        {bullets.map((b, i) => (
          <li key={b.id} className="group flex items-start gap-1.5">
            <span className="mt-2.5 w-5 shrink-0 text-right text-sm text-ink-3 tnum">{i + 1}</span>
            <textarea
              aria-label={`Line ${i + 1}`}
              rows={2}
              className="field min-h-0 flex-1 text-sm"
              value={b.text}
              onChange={(e) => update(i, e.target.value)}
            />
            <div className="flex flex-col">
              <IconButton label="Move up" className="size-6" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp className="size-3.5" />
              </IconButton>
              <IconButton label="Move down" className="size-6" disabled={i === bullets.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown className="size-3.5" />
              </IconButton>
            </div>
            <IconButton label={`Remove line ${i + 1}`} onClick={() => onChange(bullets.filter((x) => x.id !== b.id))}>
              <Trash2 className="size-4" />
            </IconButton>
          </li>
        ))}
      </ol>
      <Button size="sm" variant="ghost" className="mt-2 -ml-1" onClick={add}>
        <Plus className="size-4" /> Add a line
      </Button>
    </fieldset>
  );
}
