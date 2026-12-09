import { describe, expect, test } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { addJob, backend, newResume, noTarget, resume, signUp, skill, type Client } from "../helpers/convex";

async function withAddresses(as: Client, texts: string[]) {
  await as.mutation(api.account.saveProfile, {
    name: "Alice",
    headline: "",
    email: "",
    phone: "",
    addresses: texts.map((text, i) => ({ id: null, label: "", text, isDefault: i === 0 })),
  });
  const lib = await as.query(api.library.get, {});
  return lib!.profile!.addresses.map((a) => a.id);
}

async function alice() {
  const t = backend();
  return { t, alice: await signUp(t, "alice@example.com", "Alice") };
}

describe("creating and listing", () => {
  test("a new resume starts with what it was given and sensible defaults", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const id = await a.mutation(api.resumes.create, {
      title: "Frontend roles",
      target: { role: "Frontend Engineer", company: "Acme", posting: "React, TypeScript" },
      picks: [{ itemId: job.id, by: "you", bullets: [job.bullets[0]] }],
    });
    expect(await resume(a, id)).toMatchObject({
      title: "Frontend roles",
      target: { role: "Frontend Engineer", company: "Acme", posting: "React, TypeScript" },
      template: "classic",
      paper: "letter",
      picks: { [job.id]: { by: "you", bullets: [job.bullets[0]] } },
    });
  });

  test("the list is most recently edited first", async () => {
    const { alice: a } = await alice();
    const first = await newResume(a, [], "First");
    const second = await newResume(a, [], "Second");
    expect((await a.query(api.resumes.list, {}))!.map((r) => r.id)).toEqual([second, first]);
    await new Promise((r) => setTimeout(r, 5));
    await a.mutation(api.resumes.update, { id: first, paper: "a4" });
    expect((await a.query(api.resumes.list, {}))!.map((r) => r.id)).toEqual([first, second]);
  });
});

describe("changing settings", () => {
  // Regression: update() used to send title and target as undefined, and patch() deleted them,
  // so changing the paper size failed with "Object is missing the required field `target`".
  test.each([
    ["template", { template: "modern" as const }],
    ["paper", { paper: "a4" as const }],
    ["title", { title: "Renamed" }],
    ["target", { target: { role: "Designer", company: "Globex", posting: "Figma" } }],
    ["address", { addressId: null }],
  ])("changing only the %s leaves everything else as it was", async (_, patch) => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const id = await a.mutation(api.resumes.create, {
      title: "Original",
      target: { role: "Engineer", company: "Acme", posting: "Go" },
      template: "compact",
      paper: "letter",
      picks: [{ itemId: job.id, by: "ai", reason: "Most recent role" }],
    });
    const before = await resume(a, id);
    await a.mutation(api.resumes.update, { id, ...patch });
    const after = await resume(a, id);
    expect({ ...after, updatedAt: 0 }).toEqual({ ...before, ...patch, updatedAt: 0 });
  });

  test("every setting can change, one after another", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    await a.mutation(api.resumes.update, { id, template: "modern" });
    await a.mutation(api.resumes.update, { id, paper: "a4" });
    await a.mutation(api.resumes.update, { id, title: "Design roles" });
    await a.mutation(api.resumes.update, { id, target: { role: "Designer", company: "", posting: "" } });
    expect(await resume(a, id)).toMatchObject({
      template: "modern",
      paper: "a4",
      title: "Design roles",
      target: { role: "Designer", company: "", posting: "" },
    });
  });

  test("typing keeps spaces and new lines exactly as typed", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    await a.mutation(api.resumes.update, { id, title: "Frontend " });
    await a.mutation(api.resumes.update, { id, target: { role: " ", company: "", posting: "Line one\n\n" } });
    expect(await resume(a, id)).toMatchObject({ title: "Frontend ", target: { role: " ", posting: "Line one\n\n" } });
  });

  test("very long text is cut to the limits", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    await a.mutation(api.resumes.update, {
      id,
      title: "t".repeat(1000),
      target: { role: "r".repeat(1000), company: "c".repeat(1000), posting: "p".repeat(60_000) },
    });
    const r = await resume(a, id);
    expect(r.title).toHaveLength(300);
    expect(r.target.role).toHaveLength(300);
    expect(r.target.company).toHaveLength(300);
    expect(r.target.posting).toHaveLength(50_000);
  });

  test("the address can be one of yours, your default (unset) or none", async () => {
    const { alice: a } = await alice();
    const [home, work] = await withAddresses(a, ["Portland, OR", "Seattle, WA"]);
    const id = await newResume(a);
    expect((await resume(a, id)).addressId).toBeUndefined();
    await a.mutation(api.resumes.update, { id, addressId: work });
    expect((await resume(a, id)).addressId).toBe(work);
    await a.mutation(api.resumes.update, { id, addressId: null });
    expect((await resume(a, id)).addressId).toBeNull();
    expect(home).toBeDefined();
  });
});

describe("picks", () => {
  test("setting picks replaces them, and keeps line choices and reasons", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const [go] = await a.mutation(api.items.addMany, { items: [{ data: skill("Go") }] });
    const id = await newResume(a, [{ itemId: job.id }]);

    await a.mutation(api.resumes.setPicks, {
      id,
      picks: [
        { itemId: go, by: "ai", reason: "Named in the job post" },
        { itemId: job.id, by: "you", bullets: [job.bullets[2], job.bullets[0]] },
      ],
    });
    expect((await resume(a, id)).picks).toEqual({
      [go]: { by: "ai", reason: "Named in the job post" },
      [job.id]: { by: "you", bullets: [job.bullets[2], job.bullets[0]] },
    });

    await a.mutation(api.resumes.setPicks, { id, picks: [] });
    expect((await resume(a, id)).picks).toEqual({});
  });

  test("an item picked twice is stored once, last one wins", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const id = await newResume(a);
    await a.mutation(api.resumes.setPicks, {
      id,
      picks: [
        { itemId: job.id, by: "ai" },
        { itemId: job.id, by: "you", bullets: [] },
      ],
    });
    expect((await resume(a, id)).picks).toEqual({ [job.id]: { by: "you", bullets: [] } });
  });

  test("a line from a different item is refused", async () => {
    const { alice: a } = await alice();
    const one = await addJob(a);
    const two = await addJob(a, ["other"]);
    const id = await newResume(a);
    await expect(
      a.mutation(api.resumes.setPicks, { id, picks: [{ itemId: one.id, by: "you", bullets: [two.bullets[0]] }] }),
    ).rejects.toThrow("A picked line isn't part of its item.");
  });

  test("changing picks counts as an edit", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const id = await newResume(a);
    const before = (await resume(a, id)).updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    await a.mutation(api.resumes.setPicks, { id, picks: [{ itemId: job.id, by: "you" }] });
    expect((await resume(a, id)).updatedAt).toBeGreaterThan(before);
  });
});

describe("duplicate, delete and undo", () => {
  test("a copy has the same settings and picks, and changing it leaves the original alone", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const id = await a.mutation(api.resumes.create, {
      title: "Original",
      target: { role: "Engineer", company: "Acme", posting: "" },
      template: "modern",
      paper: "a4",
      picks: [{ itemId: job.id, by: "you", bullets: [job.bullets[1]] }],
    });
    const copy = await a.mutation(api.resumes.duplicate, { id });
    const c = await resume(a, copy);
    expect(c).toMatchObject({ title: "Original (copy)", template: "modern", paper: "a4", picks: { [job.id]: { bullets: [job.bullets[1]] } } });

    await a.mutation(api.resumes.setPicks, { id: copy, picks: [] });
    expect((await resume(a, id)).picks).toEqual({ [job.id]: { by: "you", bullets: [job.bullets[1]] } });
  });

  test("deleting removes the resume and its picks but never the library", async () => {
    const { t, alice: a } = await alice();
    const job = await addJob(a);
    const id = await newResume(a, [{ itemId: job.id }]);
    await a.mutation(api.resumes.remove, { id });
    expect(await a.query(api.resumes.list, {})).toEqual([]);
    expect((await a.query(api.library.get, {}))!.items).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.query("picks").collect())).toEqual([]);
  });

  test("undo brings back the resume, its picks and whether it was the default", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const id = await a.mutation(api.resumes.create, {
      title: "Main",
      target: { role: "Engineer", company: "Acme", posting: "Go" },
      template: "compact",
      picks: [{ itemId: job.id, by: "ai", bullets: [job.bullets[0]], reason: "Most recent role" }],
    });
    await a.mutation(api.resumes.setDefault, { id });
    const removed = await a.mutation(api.resumes.remove, { id });
    expect((await a.query(api.library.get, {}))!.profile!.defaultResumeId).toBeNull();

    const back = await a.mutation(api.resumes.restore, { removed });
    expect(await resume(a, back)).toMatchObject({
      title: "Main",
      template: "compact",
      target: { posting: "Go" },
      picks: { [job.id]: { by: "ai", bullets: [job.bullets[0]], reason: "Most recent role" } },
    });
    expect((await a.query(api.library.get, {}))!.profile!.defaultResumeId).toBe(back);
  });

  test("undo skips items and lines deleted in the meantime", async () => {
    const { alice: a } = await alice();
    const keep = await addJob(a, ["a", "b"]);
    const gone = await addJob(a);
    const id = await newResume(a, [{ itemId: keep.id, bullets: keep.bullets }, { itemId: gone.id }]);
    const removed = await a.mutation(api.resumes.remove, { id });

    await a.mutation(api.items.remove, { id: gone.id });
    await a.mutation(api.items.save, {
      id: keep.id,
      data: { kind: "experience", tags: [], role: "Engineer", org: "Acme", start: "2020-01", end: null },
      bullets: [{ id: keep.bullets[0], text: "a" }],
    });

    const back = await a.mutation(api.resumes.restore, { removed });
    expect((await resume(a, back)).picks).toEqual({ [keep.id]: { by: "you", bullets: [keep.bullets[0]] } });
  });

  test("undo falls back to the default address if the chosen one was deleted", async () => {
    const { alice: a } = await alice();
    const [, work] = await withAddresses(a, ["Portland, OR", "Seattle, WA"]);
    const id = await newResume(a);
    await a.mutation(api.resumes.update, { id, addressId: work });
    const removed = await a.mutation(api.resumes.remove, { id });
    const lib = (await a.query(api.library.get, {}))!;
    await a.mutation(api.account.saveProfile, {
      name: "Alice",
      headline: "",
      email: "",
      phone: "",
      addresses: [{ id: lib.profile!.addresses[0].id, label: "", text: "Portland, OR", isDefault: true }],
    });
    const back = await a.mutation(api.resumes.restore, { removed });
    expect((await resume(a, back)).addressId).toBeUndefined();
  });
});

describe("default resume", () => {
  test("can be set and cleared", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    await a.mutation(api.resumes.setDefault, { id });
    expect((await a.query(api.library.get, {}))!.profile!.defaultResumeId).toBe(id);
    await a.mutation(api.resumes.setDefault, { id: null });
    expect((await a.query(api.library.get, {}))!.profile!.defaultResumeId).toBeNull();
  });

  test("a resume that doesn't exist can't be the default", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    await a.mutation(api.resumes.remove, { id });
    await expect(a.mutation(api.resumes.setDefault, { id })).rejects.toThrow("That no longer exists.");
  });
});

test("noTarget helper matches an empty target", () => {
  expect(noTarget).toEqual({ role: "", company: "", posting: "" });
});

export type { Id };
