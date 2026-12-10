import { describe, expect, test } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { addJob, backend, newResume, noTarget, resume, signUp, skill } from "../helpers/convex";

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
    ["section order", { sections: ["project" as const, "skill" as const] }],
    ["hidden contact details", { hideContact: ["phone" as const] }],
    ["cover letter style", { letterTemplate: "compact" as const }],
    ["size", { size: { font: 0.95, spacing: 1.1, margin: 0.8 } }],
    ["page fitting", { autoFit: false }],
    ["cover letter", { letter: { to: "Acme", greeting: "Dear team,", body: "Hello.", closing: "Best," } }],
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

});

describe("cover letter", () => {
  const letter = { to: "Pat Lee\nAcme", greeting: "Dear Pat,", body: "One.\n\nTwo.", closing: "Best," };

  test("a resume starts without one; it's saved, replaced and removed", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    expect((await resume(a, id)).letter).toBeUndefined();
    await a.mutation(api.resumes.update, { id, letter });
    expect((await resume(a, id)).letter).toEqual(letter);
    await a.mutation(api.resumes.update, { id, letter: { ...letter, body: "Rewritten." } });
    expect((await resume(a, id)).letter?.body).toBe("Rewritten.");
    await a.mutation(api.resumes.update, { id, letter: null });
    expect((await resume(a, id)).letter).toBeUndefined();
  });

  test("other changes leave it alone, and it leaves the resume alone", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const id = await newResume(a, [{ itemId: job.id }]);
    await a.mutation(api.resumes.update, { id, letter });
    await a.mutation(api.resumes.update, { id, paper: "a4" });
    await a.mutation(api.resumes.setPicks, { id, picks: [] });
    const r = await resume(a, id);
    expect(r.letter).toEqual(letter);
    expect(r.paper).toBe("a4");
  });

  test("keeps spaces and new lines as typed, and cuts very long text", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    await a.mutation(api.resumes.update, {
      id,
      letter: { to: "t".repeat(900), greeting: "Dear  team, ", body: "b".repeat(25_000), closing: "Best,\n" },
    });
    const l = (await resume(a, id)).letter!;
    expect(l.to).toHaveLength(500);
    expect(l.body).toHaveLength(20_000);
    expect(l.greeting).toBe("Dear  team, ");
    expect(l.closing).toBe("Best,\n");
  });

  test("a letter missing a part is refused", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    await expect(a.mutation(api.resumes.update, { id, letter: { to: "", greeting: "", body: "x" } as never })).rejects.toThrow();
  });
});

describe("section order", () => {
  test("a new resume has none saved, so it prints in the default order", async () => {
    const { alice: a } = await alice();
    expect((await resume(a, await newResume(a))).sections).toBeUndefined();
  });

  test("is saved on create and on update, without repeats", async () => {
    const { alice: a } = await alice();
    const id = await a.mutation(api.resumes.create, { title: "x", target: noTarget, sections: ["experience", "skill"] });
    expect((await resume(a, id)).sections).toEqual(["experience", "skill"]);
    await a.mutation(api.resumes.update, { id, sections: ["education", "skill", "education", "project"] });
    expect((await resume(a, id)).sections).toEqual(["education", "skill", "project"]);
  });

  test("only section kinds are allowed: summaries and links print in the header", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    for (const kind of ["summary", "link", "nonsense"])
      await expect(a.mutation(api.resumes.update, { id, sections: [kind as never] })).rejects.toThrow();
  });

  test("changing it counts as an edit and leaves picks alone", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a);
    const id = await newResume(a, [{ itemId: job.id }]);
    const before = await resume(a, id);
    await new Promise((r) => setTimeout(r, 5));
    await a.mutation(api.resumes.update, { id, sections: ["project"] });
    const after = await resume(a, id);
    expect(after.updatedAt).toBeGreaterThan(before.updatedAt);
    expect(after.picks).toEqual(before.picks);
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

describe("contact details", () => {
  test("a resume shows them all until it hides some, and can show them again", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    expect((await resume(a, id)).hideContact).toBeUndefined();
    await a.mutation(api.resumes.update, { id, hideContact: ["email", "phone", "email"] });
    expect((await resume(a, id)).hideContact).toEqual(["email", "phone"]);
    await a.mutation(api.resumes.update, { id, hideContact: [] });
    expect((await resume(a, id)).hideContact).toEqual([]);
  });

  test("a new resume can start with some hidden, and copies and undo keep them hidden", async () => {
    const { alice: a } = await alice();
    const id = await a.mutation(api.resumes.create, { title: "Private", target: noTarget, hideContact: ["phone"] });
    expect((await resume(a, id)).hideContact).toEqual(["phone"]);
    const copy = await a.mutation(api.resumes.duplicate, { id });
    expect((await resume(a, copy)).hideContact).toEqual(["phone"]);
    const removed = await a.mutation(api.resumes.remove, { id });
    const back = await a.mutation(api.resumes.restore, { removed });
    expect((await resume(a, back)).hideContact).toEqual(["phone"]);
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
      sections: ["project", "experience"],
      picks: [{ itemId: job.id, by: "you", bullets: [job.bullets[1]] }],
    });
    const letter = { to: "Acme", greeting: "Dear team,", body: "Hello.", closing: "Best," };
    await a.mutation(api.resumes.update, { id, letter });
    const copy = await a.mutation(api.resumes.duplicate, { id });
    const c = await resume(a, copy);
    expect(c).toMatchObject({
      title: "Original (copy)",
      template: "modern",
      paper: "a4",
      sections: ["project", "experience"],
      letter,
      picks: { [job.id]: { bullets: [job.bullets[1]] } },
    });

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
      sections: ["education", "experience"],
      picks: [{ itemId: job.id, by: "ai", bullets: [job.bullets[0]], reason: "Most recent role" }],
    });
    await a.mutation(api.resumes.setDefault, { id });
    await a.mutation(api.resumes.update, { id, letter: { to: "Acme", greeting: "Hi,", body: "Hello.", closing: "Best," } });
    const removed = await a.mutation(api.resumes.remove, { id });
    expect((await a.query(api.library.get, {}))!.profile!.defaultResumeId).toBeNull();

    const back = await a.mutation(api.resumes.restore, { removed });
    expect(await resume(a, back)).toMatchObject({
      title: "Main",
      template: "compact",
      sections: ["education", "experience"],
      letter: { to: "Acme", body: "Hello." },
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

describe("size", () => {
  test("is kept within what can be set by hand", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    expect((await resume(a, id)).size).toBeUndefined();
    await a.mutation(api.resumes.update, { id, size: { font: 3, spacing: 0, margin: 0.1234 } });
    expect((await resume(a, id)).size).toEqual({ font: 1.15, spacing: 1, margin: 0.5 });
  });

  test("saving only a fitted size doesn't move the resume up the list", async () => {
    const { alice: a } = await alice();
    const id = await newResume(a);
    const before = (await resume(a, id)).updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    await a.mutation(api.resumes.update, { id, size: { font: 0.97, spacing: 0.95, margin: 0.9 } });
    expect((await resume(a, id)).updatedAt).toBe(before);
    await a.mutation(api.resumes.update, { id, size: { font: 1, spacing: 1, margin: 1 }, autoFit: false });
    expect((await resume(a, id)).updatedAt).toBeGreaterThan(before);
  });

  test("a new resume can start with one, and copies and undo keep it", async () => {
    const { alice: a } = await alice();
    const size = { font: 1.05, spacing: 0.9, margin: 1.2 };
    const id = await a.mutation(api.resumes.create, { title: "Big", target: noTarget, size, autoFit: false });
    expect(await resume(a, id)).toMatchObject({ size, autoFit: false });
    const copy = await a.mutation(api.resumes.duplicate, { id });
    expect(await resume(a, copy)).toMatchObject({ size, autoFit: false });
    const removed = await a.mutation(api.resumes.remove, { id });
    const back = await a.mutation(api.resumes.restore, { removed });
    expect(await resume(a, back)).toMatchObject({ size, autoFit: false });
  });
});

describe("lines you added under an AI pick", () => {
  test("are saved, copied and kept through delete and undo", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a, ["one", "two", "three"]);
    const pick = { by: "ai" as const, bullets: [job.bullets[0], job.bullets[1]], yours: [job.bullets[1]], reason: "Lead" };
    const id = await newResume(a);
    await a.mutation(api.resumes.setPicks, { id, picks: [{ itemId: job.id, ...pick }] });
    expect((await resume(a, id)).picks[job.id]).toEqual(pick);
    const copy = await a.mutation(api.resumes.duplicate, { id });
    expect((await resume(a, copy)).picks[job.id]).toEqual(pick);
    const removed = await a.mutation(api.resumes.remove, { id });
    const back = await a.mutation(api.resumes.restore, { removed });
    expect((await resume(a, back)).picks[job.id]).toEqual(pick);
  });

  test("only count under an AI pick, while they're picked, and from their own item", async () => {
    const { alice: a } = await alice();
    const job = await addJob(a, ["one", "two"]);
    const other = await addJob(a, ["x"]);
    const id = await newResume(a);
    await a.mutation(api.resumes.setPicks, {
      id,
      picks: [
        { itemId: job.id, by: "ai", bullets: [job.bullets[0]], yours: [job.bullets[0], job.bullets[1]] },
        { itemId: other.id, by: "you", yours: [other.bullets[0]] },
      ],
    });
    const r = await resume(a, id);
    expect(r.picks[job.id]).toEqual({ by: "ai", bullets: [job.bullets[0]], yours: [job.bullets[0]] });
    expect(r.picks[other.id]).toEqual({ by: "you" });
    await expect(
      a.mutation(api.resumes.setPicks, { id, picks: [{ itemId: job.id, by: "ai", yours: [other.bullets[0]] }] }),
    ).rejects.toThrow("A picked line isn't part of its item.");
  });
});
