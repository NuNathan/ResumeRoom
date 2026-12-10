"use client";

import { createContext, use, useContext } from "react";
import { browser } from "react-dom";
import { useQuery, type ConvexReactClient } from "convex/react";
import type { OptimisticLocalStore } from "convex/browser";
import { ConvexError } from "convex/values";
import type { FunctionArgs } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { AiLive, AppState, CoverLetter, Item, Pick as ResumePick, Profile, Resume } from "./types";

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

/** Errors thrown with ConvexError carry a message meant for people. */
export function errorMessage(e: unknown, fallback = "Something went wrong. Try again."): string {
  const data = (e as { data?: unknown })?.data;
  if (typeof data === "string") return data;
  const message = (data as { message?: unknown } | undefined)?.message;
  return typeof message === "string" ? message : fallback;
}

/* ---------- profile ---------- */

export async function ensureProfile(name?: string) {
  await convex().mutation(api.account.ensureProfile, { name });
}

export async function updateProfile(profile: Profile) {
  await convex().mutation(api.account.saveProfile, {
    name: profile.name,
    email: profile.email,
    phone: profile.phone,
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
    yours: p.yours?.map(bulletId),
    reason: p.reason,
  }));
}

/** `edit: false` for a change that isn't an edit, like the size fitting found: it keeps its place in the list. */
function patchResume(store: OptimisticLocalStore, id: string, fn: (r: Resume) => Resume, edit = true) {
  const list = store.getQuery(api.resumes.list, {});
  if (!list) return;
  const now = Date.now();
  const next = (list as unknown as Resume[]).map((r) => (r.id === id ? { ...fn(r), ...(edit && { updatedAt: now }) } : r));
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  store.setQuery(api.resumes.list, {}, next as unknown as typeof list);
}

export async function createResume(
  input: Pick<Resume, "title" | "target"> & Partial<Pick<Resume, "picks" | "template" | "paper" | "maxPages" | "sections" | "hideContact" | "letterTemplate" | "size" | "autoFit">>,
): Promise<string> {
  return await convex().mutation(api.resumes.create, {
    title: input.title,
    target: input.target,
    template: input.template,
    paper: input.paper,
    maxPages: input.maxPages,
    sections: input.sections,
    hideContact: input.hideContact,
    letterTemplate: input.letterTemplate,
    size: input.size,
    autoFit: input.autoFit,
    picks: input.picks && picksArg(input.picks),
  });
}

export type ResumePatch = Partial<Pick<Resume, "title" | "target" | "template" | "paper" | "maxPages" | "sections" | "hideContact" | "letterTemplate" | "size" | "autoFit">> & {
  /** A cover letter, or null to remove it. */
  letter?: CoverLetter | null;
};

export function updateResume(id: string, patch: ResumePatch) {
  return convex().mutation(
    api.resumes.update,
    { id: resumeId(id), ...patch },
    {
      optimisticUpdate: (store) =>
        patchResume(
          store,
          id,
          (r) => {
            const next = { ...r, ...patch };
            if (patch.letter === null) delete next.letter;
            return next as Resume;
          },
          // As the server decides: the size alone isn't an edit.
          !Object.entries(patch).every(([k, v]) => k === "size" || v === undefined),
        ),
    },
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

/* ---------- AI ---------- */

/**
 * What starting AI says: "started" (progress and results arrive on the resume itself),
 * "off" (the agents for it aren't set up on this deployment), "current" (nothing new to read)
 * or "buy" (the person needs to buy AI applications, or has none left).
 */
export type AiStart = "started" | "off" | "current" | "buy";

/**
 * When AI can't start for now (already working, a bad link, the daily limit), the server says so
 * as an answer rather than an error, since Convex logs every server error to the console. Here
 * it becomes an error again, for the page's usual "couldn't start" message.
 */
function orRefused(answer: AiStart | { refused: string }): AiStart {
  if (typeof answer === "object") throw new ConvexError(answer.refused);
  return answer;
}

/** Read the job post (at its link, or as pasted) and research the company. */
export async function startReadJob(id: string): Promise<AiStart> {
  return orRefused(await convex().mutation(api.ai.readJob, { id: resumeId(id) }));
}

/** Start AI choosing what goes on a resume. It reads the job first if it needs to. */
export async function startTailor(id: string, withLetter = false): Promise<AiStart> {
  return orRefused(await convex().mutation(api.ai.tailor, { id: resumeId(id), ...(withLetter && { letter: true }) }));
}

/** Start AI writing a resume's cover letter. It replaces the current letter when it's done. */
export async function startLetter(id: string, notes: string): Promise<AiStart> {
  return orRefused(await convex().mutation(api.ai.writeLetter, { id: resumeId(id), notes }));
}

/**
 * What a running AI run on this resume has so far. Subscribes only while `running`, so the
 * frequent updates cost nothing the rest of the time.
 */
export function useAiLive(id: string, running: boolean): AiLive | null {
  return useQuery(api.ai.live, running ? { id: resumeId(id) } : "skip") ?? null;
}

/* ---------- account ---------- */

/** The packs of AI applications on sale, cheapest first. Undefined while loading. */
export function usePacks() {
  return useQuery(api.billing.packs);
}

/** The signed-in person's purchases, newest first. Undefined while loading. */
export function usePurchases() {
  return useQuery(api.billing.purchases);
}

/** Go to Stripe's checkout for a pack. Comes back to the account page. */
export async function startCheckout(pack: string) {
  window.location.assign(await convex().action(api.billing.checkout, { pack }));
}

/**
 * Back from checkout: add the pack from it now, rather than waiting for Stripe's webhook. Returns the
 * AI applications it added, or null while Stripe hasn't confirmed the payment.
 */
export async function confirmCheckout(session: string): Promise<number | null> {
  return await convex().action(api.billing.confirmCheckout, { session });
}

export async function loadSampleData() {
  await convex().mutation(api.account.loadSample, {});
}

export async function clearLibrary() {
  await convex().mutation(api.account.clearLibrary, {});
}
