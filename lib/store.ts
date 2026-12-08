"use client";

import { createContext, use, useContext } from "react";
import { browser } from "react-dom";
import type { ConvexReactClient } from "convex/react";
import type { OptimisticLocalStore } from "convex/browser";
import type { FunctionArgs } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { AppState, Item, Pick as ResumePick, Profile, Resume } from "./types";

/**
 * The app's data, backed by Convex. The app shell loads the library and resumes and
 * provides them here; the actions below write through Convex mutations. Resume edits
 * apply optimistically so picking and typing stay instant.
 */

/** What the app shell provides: the data once loaded, and a promise for it until then. */
export type AppData = { state: AppState | null; ready: Promise<AppState> };

export const AppContext = createContext<AppData | null>(null);

/**
 * Library and resumes for pages inside the app shell. Suspends until they load, so call
 * it inside a <Suspense> boundary; every app page has one with the loading placeholder.
 *
 * The shell always renders the page (rather than a placeholder in its place), so Next's
 * instant-navigation check can see it.
 */
export function useApp(): AppState {
  const data = useContext(AppContext);
  if (!data) throw new Error("useApp must be used inside the app shell.");
  // The data comes from Convex in the browser, so the server sends the Suspense fallback.
  use(browser("Your library loads from Convex in the browser."));
  // Always call use() here, even once loaded: React needs the same use() calls on every
  // render of a component that suspended. Once resolved it returns without suspending.
  const firstLoad = use(data.ready);
  return data.state ?? firstLoad;
}

let client: ConvexReactClient | null = null;

/** The app shell registers its Convex client so the actions below can use it. */
export function registerClient(c: ConvexReactClient) {
  client = c;
}

function convex(): ConvexReactClient {
  if (!client) throw new Error("Convex isn't ready yet.");
  return client;
}

/* Ids come from the server as strings; these mark where they go back in. */
const itemId = (id: string) => id as Id<"items">;
const resumeId = (id: string) => id as Id<"resumes">;
const bulletId = (id: string) => id as Id<"bullets">;
const addressId = (id: string) => id as Id<"addresses">;

/** Errors thrown with ConvexError carry a message meant for people. */
export function errorMessage(e: unknown, fallback = "Something went wrong. Try again."): string {
  const data = (e as { data?: unknown })?.data;
  return typeof data === "string" ? data : fallback;
}

/* ---------- profile ---------- */

export async function ensureProfile(name?: string) {
  await convex().mutation(api.account.ensureProfile, { name });
}

export async function updateProfile(profile: Profile, existingAddressIds: Set<string>) {
  const defaultId = profile.defaultAddressId ?? profile.addresses[0]?.id;
  await convex().mutation(api.account.saveProfile, {
    name: profile.name,
    headline: profile.headline,
    email: profile.email,
    phone: profile.phone,
    addresses: profile.addresses.map((a) => ({
      id: existingAddressIds.has(a.id) ? addressId(a.id) : null,
      label: a.label,
      text: a.text,
      isDefault: a.id === defaultId,
    })),
  });
}

/* ---------- items ---------- */

/** An item's fields without its id, timestamps or bullets: what the server stores on the item. */
type ItemData = FunctionArgs<typeof api.items.save>["data"];

function itemData(item: Item): ItemData {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, createdAt, ...rest } = item;
  const data: Record<string, unknown> = { ...rest };
  delete data.bullets;
  return data as ItemData;
}

/**
 * Save an item. `original` is the item as it was loaded (undefined for a new one), so
 * bullets that already exist keep their ids, and their place on resumes.
 */
export async function saveItem(item: Item, original?: Item) {
  const known = new Set(original && "bullets" in original ? original.bullets.map((b) => b.id) : []);
  await convex().mutation(api.items.save, {
    id: original ? itemId(item.id) : undefined,
    data: itemData(item),
    bullets:
      "bullets" in item
        ? item.bullets.map((b) => ({ id: known.has(b.id) ? bulletId(b.id) : null, text: b.text }))
        : undefined,
  });
}

export async function addItems(items: Item[]) {
  await convex().mutation(api.items.addMany, {
    items: items.map((i) => ({
      data: itemData(i),
      bullets: "bullets" in i ? i.bullets.map((b) => b.text) : undefined,
    })),
  });
}

export async function duplicateItem(id: string) {
  await convex().mutation(api.items.duplicate, { id: itemId(id) });
}

/** Delete an item everywhere. Returns a function that undoes it. */
export async function deleteItem(id: string): Promise<() => Promise<void>> {
  const removed = await convex().mutation(api.items.remove, { id: itemId(id) });
  return async () => {
    await convex().mutation(api.items.restore, { removed });
  };
}

/* ---------- resumes ---------- */

function picksArg(picks: Record<string, ResumePick>) {
  return Object.entries(picks).map(([id, p]) => ({
    itemId: itemId(id),
    by: p.by,
    bullets: p.bullets?.map(bulletId),
    reason: p.reason,
  }));
}

function patchResume(store: OptimisticLocalStore, id: string, fn: (r: Resume) => Resume) {
  const list = store.getQuery(api.resumes.list, {});
  if (!list) return;
  const now = Date.now();
  const next = (list as unknown as Resume[]).map((r) => (r.id === id ? { ...fn(r), updatedAt: now } : r));
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  store.setQuery(api.resumes.list, {}, next as unknown as typeof list);
}

export async function createResume(
  input: Pick<Resume, "title" | "target"> & Partial<Pick<Resume, "picks" | "template" | "paper" | "addressId">>,
): Promise<string> {
  return await convex().mutation(api.resumes.create, {
    title: input.title,
    target: input.target,
    template: input.template,
    paper: input.paper,
    addressId: input.addressId == null ? input.addressId : addressId(input.addressId),
    picks: input.picks && picksArg(input.picks),
  });
}

export type ResumePatch = Partial<Pick<Resume, "title" | "target" | "template" | "paper">> & {
  addressId?: string | null;
};

export function updateResume(id: string, patch: ResumePatch) {
  return convex().mutation(
    api.resumes.update,
    {
      id: resumeId(id),
      ...patch,
      addressId: patch.addressId == null ? patch.addressId : addressId(patch.addressId),
    },
    { optimisticUpdate: (store) => patchResume(store, id, (r) => ({ ...r, ...patch })) },
  );
}

export function setPicks(id: string, picks: Record<string, ResumePick>) {
  return convex().mutation(
    api.resumes.setPicks,
    { id: resumeId(id), picks: picksArg(picks) },
    { optimisticUpdate: (store) => patchResume(store, id, (r) => ({ ...r, picks })) },
  );
}

export async function duplicateResume(id: string) {
  await convex().mutation(api.resumes.duplicate, { id: resumeId(id) });
}

/** Delete a resume. Returns a function that undoes it. */
export async function deleteResume(id: string): Promise<() => Promise<void>> {
  const removed = await convex().mutation(api.resumes.remove, { id: resumeId(id) });
  return async () => {
    await convex().mutation(api.resumes.restore, { removed });
  };
}

export function setDefaultResume(id: string | null) {
  return convex().mutation(
    api.resumes.setDefault,
    { id: id === null ? null : resumeId(id) },
    {
      optimisticUpdate: (store) => {
        const lib = store.getQuery(api.library.get, {});
        if (lib?.profile) store.setQuery(api.library.get, {}, { ...lib, profile: { ...lib.profile, defaultResumeId: id as Id<"resumes"> | null } });
      },
    },
  );
}

/* ---------- account ---------- */

export async function loadSampleData() {
  await convex().mutation(api.account.loadSample, {});
}

export async function clearLibrary() {
  await convex().mutation(api.account.clearLibrary, {});
}
