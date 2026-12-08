"use client";

import { use, useSyncExternalStore } from "react";
import { browser } from "react-dom";
import { emptyState, sampleState } from "./seed";
import type { AppState, Item, Profile, Resume, Session } from "./types";
import { uid } from "./format";

/**
 * Front-end-only store. Everything lives in localStorage until a backend exists.
 * Swap these functions for Convex queries/mutations later; components only use the hooks
 * and actions exported here.
 */

const KEY = "longlist:v1";
let state: AppState | null = null;
const listeners = new Set<() => void>();

function read(): AppState {
  if (state) return state;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed?.version === 1) return (state = migrate(parsed));
    }
  } catch {
    /* fall through to sample data */
  }
  return (state = sampleState(null));
}

/** Older saves kept a single `location` string on the profile. */
function migrate(s: AppState): AppState {
  const p = s.profile as AppState["profile"] & { location?: string };
  if (Array.isArray(p.addresses)) return s;
  const { location, ...rest } = p;
  const addresses = location ? [{ id: uid("a"), label: "", text: location }] : [];
  return { ...s, profile: { ...rest, addresses, defaultAddressId: addresses[0]?.id } };
}

function write(next: AppState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
  listeners.forEach((l) => l());
}

function update(fn: (s: AppState) => AppState) {
  write(fn(read()));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      state = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Null on the server and during hydration. For chrome that renders before data loads. */
export function useAppState(): AppState | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

/**
 * The library, read from this browser's storage. Suspends on the server, so call it
 * inside a <Suspense> boundary; the boundary's fallback is the prerendered HTML.
 */
export function useLibrary(): AppState {
  use(browser("The library is stored in this browser until a backend exists."));
  return useSyncExternalStore(subscribe, read, read);
}

/* ---------- session ---------- */

export function signIn(email: string) {
  const name = email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const current = read();
  // Signing in to the demo keeps any existing library; a fresh browser gets sample data.
  write({ ...current, session: { name: current.profile.name || name, email } });
}

export function createAccount(session: Session) {
  write(emptyState(session));
}

export function signOut() {
  update((s) => ({ ...s, session: null }));
}

export function loadSampleData() {
  update((s) => sampleState(s.session));
}

/* ---------- profile ---------- */

export function updateProfile(profile: Profile) {
  update((s) => ({ ...s, profile }));
}

/* ---------- items ---------- */

export function saveItem(item: Item) {
  update((s) => {
    const exists = s.items.some((i) => i.id === item.id);
    return {
      ...s,
      items: exists ? s.items.map((i) => (i.id === item.id ? item : i)) : [...s.items, item],
    };
  });
}

export function addItems(items: Item[]) {
  update((s) => ({ ...s, items: [...s.items, ...items] }));
}

export function deleteItem(id: string) {
  update((s) => ({
    ...s,
    items: s.items.filter((i) => i.id !== id),
    resumes: s.resumes.map((r) => {
      if (!(id in r.picks)) return r;
      const picks = { ...r.picks };
      delete picks[id];
      return { ...r, picks };
    }),
  }));
}

/* ---------- resumes ---------- */

export function createResume(
  input: Pick<Resume, "title" | "target"> & Partial<Pick<Resume, "picks" | "template" | "paper" | "addressId">>,
): Resume {
  const now = Date.now();
  const resume: Resume = {
    id: uid("r"),
    title: input.title,
    target: input.target,
    picks: input.picks ?? {},
    template: input.template ?? "classic",
    paper: input.paper ?? "letter",
    addressId: input.addressId,
    createdAt: now,
    updatedAt: now,
  };
  update((s) => ({ ...s, resumes: [resume, ...s.resumes] }));
  return resume;
}

export function updateResume(id: string, fn: (r: Resume) => Resume) {
  update((s) => ({
    ...s,
    resumes: s.resumes.map((r) => (r.id === id ? { ...fn(r), updatedAt: Date.now() } : r)),
  }));
}

export function duplicateResume(id: string) {
  update((s) => {
    const src = s.resumes.find((r) => r.id === id);
    if (!src) return s;
    const now = Date.now();
    const copy: Resume = { ...src, id: uid("r"), title: `${src.title} (copy)`, createdAt: now, updatedAt: now };
    return { ...s, resumes: [copy, ...s.resumes] };
  });
}

export function deleteResume(id: string) {
  update((s) => ({
    ...s,
    resumes: s.resumes.filter((r) => r.id !== id),
    defaultResumeId: s.defaultResumeId === id ? null : s.defaultResumeId,
  }));
}

export function setDefaultResume(id: string | null) {
  update((s) => ({ ...s, defaultResumeId: id }));
}

/* ---------- undo ---------- */

export function snapshot(): AppState {
  return read();
}

export function restore(s: AppState) {
  write(s);
}

export function clearLibrary() {
  update((s) => ({ ...s, items: [], resumes: [], defaultResumeId: null }));
}
