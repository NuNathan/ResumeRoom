"use client";

import { useMemo, useState } from "react";
import {
  ExternalLink,
  FileUp,
  Mail,
  MapPin,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { KINDS, LIBRARY_ORDER, itemText, itemTitle } from "@/lib/kinds";
import { defaultAddress } from "@/lib/compose";
import { formatMonth, formatRange, plural, stripProtocol } from "@/lib/format";
import { addItems, deleteItem, duplicateItem, errorMessage, loadSampleData } from "@/lib/store";
import type { Item, ItemKind, ItemOf, Resume } from "@/lib/types";
import { useApp } from "./app-shell";
import { ImportDialog } from "./import-dialog";
import { ItemEditor, blankItem } from "./item-editor";
import { NewResumeDialog } from "./new-resume-dialog";
import { GroupSelect } from "./group-select";
import { ProfileDialog } from "./profile-dialog";
import { onResumesText } from "./resume-impact";
import { Button, ConfirmDialog, IconButton, Menu, toast } from "./ui";

type Editing = { item: Item; isNew: boolean } | null;

export function Library() {
  const { profile, items, resumes } = useApp();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [newResumeOpen, setNewResumeOpen] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<Item | null>(null);

  /** Which saved resumes pick each item. Editing an item changes all of them. */
  const usage = useMemo(() => {
    const m = new Map<string, Resume[]>();
    for (const r of resumes) for (const id of Object.keys(r.picks)) m.set(id, [...(m.get(id) ?? []), r]);
    return m;
  }, [resumes]);

  const skillGroups = useMemo(
    () => [...new Set(["Languages", "Frameworks", "Tools", "Practices", ...items.flatMap((i) => (i.kind === "skill" ? [i.group] : []))])],
    [items],
  );

  const q = query.trim().toLowerCase();
  const visible = q ? items.filter((i) => itemText(i).includes(q)) : items;
  const byKind = (k: ItemKind) => visible.filter((i) => i.kind === k);

  const add = (kind: ItemKind) => setEditing({ item: blankItem(kind), isNew: true });
  const edit = (item: Item) => setEditing({ item, isNew: false });
  const reallyRemove = async (item: Item) => {
    try {
      const undo = await deleteItem(item.id);
      toast(`Deleted “${itemTitle(item)}”`, {
        label: "Undo",
        run: () => void undo().catch((e) => toast(errorMessage(e, "Couldn't undo. It may have changed since."))),
      });
    } catch (e) {
      toast(errorMessage(e, "Couldn't delete it. Check your connection and try again."));
    }
  };
  // Deleting something that's on saved resumes takes it off them too, so ask first.
  const remove = (item: Item) => (usage.get(item.id)?.length ? setConfirmDelete(item) : reallyRemove(item));
  const actions: RowActions = { edit, remove, usage };

  const empty = items.length === 0;

  return (
    <div className="mx-auto max-w-[90rem] px-4 pt-8 pb-24 sm:px-6 lg:pt-12">
      {/* Profile */}
      <header className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1">
          <h1 className="display text-4xl sm:text-5xl">{profile.name || "Your name"}</h1>
          <p className="mt-2 text-lg text-ink-2">{profile.headline || "Add a headline, like “Product designer”"}</p>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
            {profile.email && <Contact icon={<Mail />}>{profile.email}</Contact>}
            {profile.phone && <Contact icon={<Phone />}>{profile.phone}</Contact>}
            {defaultAddress(profile) && (
              <Contact icon={<MapPin />}>
                {defaultAddress(profile)!.text}
                {profile.addresses.length > 1 && (
                  <span className="text-ink-3"> and {plural(profile.addresses.length - 1, "other address", "other addresses")}</span>
                )}
              </Contact>
            )}
            <li>
              <button onClick={() => setProfileOpen(true)} className="font-semibold text-pen underline-offset-4 hover:underline">
                Edit details
              </button>
            </li>
          </ul>
        </div>
        {!empty && (
          <Button variant="primary" size="lg" onClick={() => setNewResumeOpen(true)}>
            <Plus className="size-4.5" /> New resume
          </Button>
        )}
      </header>

      {empty ? (
        <EmptyLibrary onImport={() => setImportOpen(true)} onAdd={() => add("experience")} />
      ) : (
        <div className="mt-10 grid gap-8 lg:grid-cols-[13rem_1fr]">
          {/* Index */}
          <aside className="hidden lg:block">
            <nav aria-label="Library sections" className="sticky top-24">
              <p className="mb-2 text-sm text-ink-2">{plural(items.length, "item")} in your library</p>
              <ul className="grid gap-px text-sm">
                {LIBRARY_ORDER.map((k) => {
                  const count = items.filter((i) => i.kind === k).length;
                  return (
                    <li key={k}>
                      <a
                        href={`#${k}`}
                        className="flex items-center justify-between rounded-[5px] px-2.5 py-1.5 font-medium hover:bg-ink/[0.06]"
                      >
                        <span className={count ? "" : "text-ink-3"}>{KINDS[k].label}</span>
                        <span className="text-ink-3 tnum">{count}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>

          <div className="min-w-0">
            {/* Toolbar */}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div className="relative min-w-56 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
                <label htmlFor="lib-search" className="sr-only">
                  Search your library
                </label>
                <input
                  id="lib-search"
                  type="search"
                  className="field pl-9"
                  placeholder="Search your library"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <Menu
                label="Add to library"
                align="end"
                trigger={(p) => (
                  <Button {...p}>
                    <Plus className="size-4" /> Add
                  </Button>
                )}
                items={LIBRARY_ORDER.map((k) => ({
                  label: KINDS[k].noun.charAt(0).toUpperCase() + KINDS[k].noun.slice(1),
                  onSelect: () => add(k),
                }))}
              />
              <Button onClick={() => setImportOpen(true)}>
                <FileUp className="size-4" /> Import resume
              </Button>
            </div>

            {/* The long sheet */}
            <div className="rounded-paper bg-sheet px-5 shadow-paper sm:px-10">
              {q && visible.length === 0 && (
                <div className="py-16 text-center">
                  <p className="font-semibold">Nothing matches “{query}”</p>
                  <p className="mt-1 text-sm text-ink-2">Try a company, a skill, or a word from one of your bullet points.</p>
                  <Button size="sm" className="mt-4" onClick={() => setQuery("")}>
                    <X className="size-4" /> Clear search
                  </Button>
                </div>
              )}
              {LIBRARY_ORDER.map((k) => {
                const list = byKind(k);
                if (q && list.length === 0) return null;
                return (
                  <section key={k} id={k} aria-labelledby={`${k}-h`} className="scroll-mt-24 border-b border-rule py-8 last:border-b-0">
                    <div className="mb-3 flex items-baseline justify-between gap-4">
                      <h2 id={`${k}-h`} className="display-semi text-2xl">
                        {KINDS[k].label}
                        <span className="ml-2.5 align-middle text-sm font-medium text-ink-3 tnum [font-variation-settings:'wdth'_100]">
                          {list.length}
                        </span>
                      </h2>
                      <Button size="sm" variant="ghost" onClick={() => add(k)}>
                        <Plus className="size-4" /> Add {KINDS[k].noun}
                      </Button>
                    </div>
                    {list.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-dashed border-rule-strong px-4 py-4 text-sm text-ink-2">
                        <span>{KINDS[k].empty}</span>
                      </div>
                    ) : k === "skill" ? (
                      <Skills skills={list as ItemOf<"skill">[]} groups={skillGroups} actions={actions} />
                    ) : (
                      <ul className="divide-y divide-rule">
                        {list.map((item) => (
                          <Row key={item.id} item={item} actions={actions} />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ItemEditor
        item={editing?.item ?? null}
        isNew={!!editing?.isNew}
        groups={skillGroups}
        usedOn={editing ? (usage.get(editing.item.id) ?? []) : []}
        onClose={() => setEditing(null)}
      />
      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title={confirmDelete ? `Delete “${itemTitle(confirmDelete)}”?` : ""}
        confirmLabel={
          confirmDelete ? `Delete and update ${plural(usage.get(confirmDelete.id)?.length ?? 0, "resume")}` : "Delete"
        }
        danger
        onConfirm={() => confirmDelete && reallyRemove(confirmDelete)}
      >
        {confirmDelete && (
          <p>
            {onResumesText(usage.get(confirmDelete.id) ?? [])} Deleting it from your library also takes it off{" "}
            {(usage.get(confirmDelete.id)?.length ?? 0) === 1 ? "that resume" : "those resumes"}.
          </p>
        )}
      </ConfirmDialog>
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} existing={items} />
      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} profile={profile} />
      <NewResumeDialog open={newResumeOpen} onClose={() => setNewResumeOpen(false)} />
    </div>
  );
}

function Contact({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className="text-ink-3 [&>svg]:size-3.5" aria-hidden="true">
        {icon}
      </span>
      {children}
    </li>
  );
}

/* ---------------------------------------------------------------- Empty state */

function EmptyLibrary({ onImport, onAdd }: { onImport: () => void; onAdd: () => void }) {
  return (
    <section className="mt-12 grid gap-10 rounded-paper bg-sheet p-8 shadow-paper sm:p-12 lg:grid-cols-[1fr_22rem]">
      <div>
        <h2 className="display-semi text-2xl">Start your library</h2>
        <p className="mt-3 max-w-[54ch] text-ink-2">
          Put in everything you might ever want on a resume: every job, project, skill, award and link. It doesn&apos;t
          have to be polished. When you apply somewhere, you&apos;ll pick the parts that fit.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button variant="primary" size="lg" onClick={onImport}>
            <FileUp className="size-4.5" /> Import a resume
          </Button>
          <Button size="lg" onClick={onAdd}>
            <Pencil className="size-4" /> Add things by hand
          </Button>
        </div>
        <button
          onClick={() =>
            loadSampleData()
              .then(() => toast("Loaded the sample library"))
              .catch((e) => toast(errorMessage(e, "Couldn't load the sample library. Try again.")))
          }
          className="mt-6 text-sm text-ink-2 underline underline-offset-4 hover:text-ink"
        >
          Or explore with a sample library
        </button>
      </div>
      <ol className="grid content-start gap-5 border-t border-rule pt-8 text-sm lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
        {[
          ["Fill your library", "Import old resumes or type it in. More is better."],
          ["Start a resume for a job", "Paste the job post so AI knows what matters."],
          ["Pick what goes on it", "Let AI highlight the best fit, or highlight it yourself."],
          ["Download the PDF", "One page, ready to send."],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full border border-rule-strong text-xs font-semibold tnum">
              {i + 1}
            </span>
            <span>
              <span className="block font-semibold">{t}</span>
              <span className="text-ink-2">{d}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------------------------------------------------------------- Rows */

type RowActions = { edit: (i: Item) => void; remove: (i: Item) => void; usage: Map<string, Resume[]> };

function RowMenu({ item, actions }: { item: Item; actions: RowActions }) {
  return (
    <Menu
      label={`Actions for ${itemTitle(item)}`}
      trigger={(p) => (
        <IconButton {...p} label={`More actions for ${itemTitle(item)}`}>
          <MoreHorizontal className="size-4.5" />
        </IconButton>
      )}
      items={[
        { label: "Edit", icon: <Pencil />, onSelect: () => actions.edit(item) },
        {
          label: "Duplicate",
          icon: <Plus />,
          onSelect: () =>
            duplicateItem(item.id)
              .then(() => toast("Duplicated"))
              .catch((e) => toast(errorMessage(e, "Couldn't duplicate it. Try again."))),
        },
        "divider",
        { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => actions.remove(item) },
      ]}
    />
  );
}

function Usage({ n }: { n?: number }) {
  if (!n) return null;
  return <span className="text-xs text-ink-3">On {plural(n, "resume")}</span>;
}

function Row({ item, actions }: { item: Item; actions: RowActions }) {
  const [expanded, setExpanded] = useState(false);
  const { title, sub, date, bullets, href, body } = rowParts(item);
  const shown = expanded ? bullets : bullets.slice(0, 3);
  const hidden = bullets.length - shown.length;

  return (
    <li className="group grid grid-cols-[1fr_auto] gap-x-6 py-4">
      <div className="min-w-0">
        <button
          onClick={() => actions.edit(item)}
          className="block text-left font-semibold decoration-rule-strong underline-offset-4 hover:underline"
        >
          {title}
        </button>
        {sub && <p className="text-ink-2">{sub}</p>}
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="mt-0.5 inline-flex items-center gap-1 text-sm text-pen underline-offset-4 hover:underline"
          >
            {stripProtocol(href)} <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        )}
        {body && <p className="mt-1.5 max-w-[68ch] text-ink-2">{body}</p>}
        {shown.length > 0 && (
          <ul className="mt-2 max-w-[72ch] list-disc space-y-1 pl-5 text-[0.9375rem] leading-snug text-ink-2 marker:text-ink-3">
            {shown.map((b) => (
              <li key={b.id}>{b.text}</li>
            ))}
          </ul>
        )}
        {bullets.length > 3 && (
          <button
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            className="mt-1.5 ml-5 text-sm font-semibold text-pen underline-offset-4 hover:underline"
          >
            {expanded ? "Show less" : `Show ${hidden} more`}
          </button>
        )}
      </div>
      <div className="flex flex-col items-end gap-1 text-right">
        <div className="flex items-center gap-1">
          {date && <span className="text-sm text-ink-2 tnum">{date}</span>}
          <span className="opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            <RowMenu item={item} actions={actions} />
          </span>
        </div>
        <Usage n={actions.usage.get(item.id)?.length} />
      </div>
    </li>
  );
}

function rowParts(item: Item): {
  title: string;
  sub?: string;
  date?: string;
  bullets: { id: string; text: string }[];
  href?: string;
  body?: string;
} {
  switch (item.kind) {
    case "experience":
    case "volunteering":
      return {
        title: item.role,
        sub: [item.org, item.location].filter(Boolean).join(", "),
        date: formatRange(item.start, item.end),
        bullets: item.bullets,
      };
    case "project":
      return { title: item.name, sub: item.subtitle, date: formatRange(item.start, item.end), bullets: item.bullets, href: item.url };
    case "education":
      return {
        title: item.degree,
        sub: [item.school, item.location].filter(Boolean).join(", "),
        date: formatRange(item.start, item.end),
        bullets: item.bullets,
      };
    case "certification":
      return { title: item.name, sub: item.issuer, date: formatMonth(item.date), bullets: [], href: item.url };
    case "achievement":
      return { title: item.title, sub: item.issuer, date: formatMonth(item.date), bullets: [], body: item.detail };
    case "summary":
      return { title: item.label, bullets: [], body: item.text };
    case "link":
      return { title: item.label, bullets: [], href: item.url };
    case "skill":
      return { title: item.name, bullets: [] };
  }
}

/* ---------------------------------------------------------------- Skills */

function Skills({ skills, groups, actions }: { skills: ItemOf<"skill">[]; groups: string[]; actions: RowActions }) {
  const [text, setText] = useState("");
  const [group, setGroup] = useState(groups[0] ?? "Tools");
  const byGroup = groups.map((g) => ({ g, list: skills.filter((s) => s.group === g) })).filter((x) => x.list.length);

  function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    const names = text
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!names.length) return;
    addItems(names.map((name) => ({ kind: "skill", id: "", createdAt: 0, name, group, tags: [name.toLowerCase()] })))
      .then(() => {
        toast(`Added ${plural(names.length, "skill")} to ${group}`);
        setText("");
      })
      .catch((e) => toast(errorMessage(e, "Couldn't add those skills. Try again.")));
  }

  return (
    <div>
      <dl className="grid gap-4">
        {byGroup.map(({ g, list }) => (
          <div key={g} className="grid gap-2 sm:grid-cols-[9rem_1fr]">
            <dt className="pt-1 text-sm font-semibold text-ink-2">{g}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {list.map((s) => (
                <span key={s.id} className="group/chip inline-flex items-center rounded-control border border-rule bg-desk/40 text-sm">
                  <button onClick={() => actions.edit(s)} className="py-1 pr-1 pl-2.5 font-medium hover:text-pen">
                    {s.name}
                    {actions.usage.get(s.id)?.length ? (
                      <span className="sr-only">, on {plural(actions.usage.get(s.id)!.length, "resume")}</span>
                    ) : null}
                  </button>
                  <button
                    onClick={() => actions.remove(s)}
                    aria-label={`Delete ${s.name}`}
                    className="grid size-6 place-items-center rounded-r-control text-ink-3 hover:text-red"
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <form onSubmit={quickAdd} className="mt-5 flex flex-wrap gap-2 border-t border-dashed border-rule pt-4">
        <label htmlFor="quick-skill" className="sr-only">
          Add skills
        </label>
        <input
          id="quick-skill"
          className="field h-9 min-w-48 flex-1 py-1 text-sm"
          placeholder="Add skills, separated by commas"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <GroupSelect aria-label="Group for new skills" small value={group} groups={groups} onChange={setGroup} className="min-w-44" />
        <Button size="sm" type="submit" className="h-9">
          Add
        </Button>
      </form>
    </div>
  );
}

