"use client";

import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { errorMessage, updateProfile, useApp } from "@/lib/store";
import { plural, uid } from "@/lib/format";
import type { Address, Profile } from "@/lib/types";
import { ResumeImpact, titleList } from "./resume-impact";
import { Button, Dialog, Field, IconButton, toast } from "./ui";

type TextKey = "name" | "headline" | "email" | "phone";

const FIELDS: { key: TextKey; label: string; type?: string; auto?: string; half?: boolean; hint?: string }[] = [
  { key: "name", label: "Full name", auto: "name" },
  { key: "headline", label: "Headline", hint: "A few words under your name, like “Frontend engineer”." },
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
  const [addresses, setAddresses] = useState<Address[]>(() =>
    profile.addresses.length ? profile.addresses : [{ id: uid("a"), label: "", text: "" }],
  );
  const [defaultId, setDefaultId] = useState(profile.defaultAddressId ?? profile.addresses[0]?.id ?? addresses[0].id);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { resumes } = useApp();
  const existingIds = new Set(profile.addresses.map((a) => a.id));
  // Resumes that chose an address you've removed go back to your default.
  const keptIds = new Set(addresses.filter((a) => a.text.trim()).map((a) => a.id));
  const losingAddress = resumes.filter((r) => r.addressId && !keptIds.has(r.addressId));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.name.trim()) return setError("Add your name. It's the first line of every resume.");
    const kept = addresses
      .map((a) => ({ ...a, label: a.label.trim(), text: a.text.trim() }))
      .filter((a) => a.text);
    setSaving(true);
    try {
      await updateProfile(
        { ...draft, addresses: kept, defaultAddressId: kept.some((a) => a.id === defaultId) ? defaultId : kept[0]?.id },
        existingIds,
      );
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
            {losingAddress.length > 0 &&
              ` ${titleList(losingAddress)} ${losingAddress.length === 1 ? "uses an address" : "use addresses"} you removed and will switch to your default.`}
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

      <AddressesEditor addresses={addresses} onChange={setAddresses} defaultId={defaultId} onDefault={setDefaultId} />

      <div className="col-span-2 mt-2 flex justify-end gap-2">
        <Button onClick={onDone}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : resumes.length ? `Save and update ${plural(resumes.length, "resume")}` : "Save details"}
        </Button>
      </div>
    </form>
  );
}

function AddressesEditor({
  addresses,
  onChange,
  defaultId,
  onDefault,
}: {
  addresses: Address[];
  onChange: (a: Address[]) => void;
  defaultId: string;
  onDefault: (id: string) => void;
}) {
  const group = useId();
  const set = (id: string, patch: Partial<Address>) => onChange(addresses.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const remove = (id: string) => {
    const next = addresses.filter((a) => a.id !== id);
    onChange(next);
    if (id === defaultId && next[0]) onDefault(next[0].id);
  };

  return (
    <fieldset className="col-span-2">
      <legend className="text-sm font-semibold">Addresses</legend>
      <p className="mt-1 text-sm text-ink-2">
        Add each place you might apply from. Every resume can use a different one; new ones use your default.
      </p>
      <ul className="mt-3 grid gap-2.5">
        {addresses.map((a, i) => (
          <li key={a.id} className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1.5 rounded-control border border-rule p-3 sm:grid-cols-[1fr_10rem_auto]">
            <label className="min-w-0">
              <span className="sr-only">Address {i + 1}</span>
              <input
                className="field"
                autoComplete={i === 0 ? "address-level2" : "off"}
                placeholder="City and state, or a full address"
                value={a.text}
                onChange={(e) => set(a.id, { text: e.target.value })}
              />
            </label>
            <label className="col-start-1 min-w-0 sm:col-start-auto">
              <span className="sr-only">Label for address {i + 1}</span>
              <input
                className="field text-sm"
                placeholder="Label (optional)"
                value={a.label}
                onChange={(e) => set(a.id, { label: e.target.value })}
              />
            </label>
            <IconButton
              label={`Remove address ${i + 1}`}
              className="row-start-1 mt-1 sm:row-start-auto"
              disabled={addresses.length === 1 && !a.text}
              onClick={() => remove(a.id)}
            >
              <Trash2 className="size-4" />
            </IconButton>
            <label className="col-span-full flex items-center gap-2 text-sm text-ink-2">
              <input
                type="radio"
                name={group}
                className="size-4 accent-pen"
                checked={a.id === defaultId}
                onChange={() => onDefault(a.id)}
              />
              Default for new resumes
            </label>
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        variant="ghost"
        className="mt-2 -ml-1"
        onClick={() => onChange([...addresses, { id: uid("a"), label: "", text: "" }])}
      >
        <Plus className="size-4" /> Add another address
      </Button>
    </fieldset>
  );
}
