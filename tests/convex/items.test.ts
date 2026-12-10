import { describe, expect, test } from "vitest";
import { api } from "@/convex/_generated/api";
import { addJob, backend, bulletIds, job, newResume, resume, signUp, skill, type Client } from "../helpers/convex";

async function alice() {
  const t = backend();
  return { t, alice: await signUp(t, "alice@example.com", "Alice") };
}

const items = async (as: Client) => (await as.query(api.library.get, {}))!.items;

describe("saving an item", () => {
  test("a new item keeps its fields and its lines in order", async () => {
    const { alice: a } = await alice();
    const { id } = await addJob(a, ["first", "second", "third"], { location: "Remote" });
    const [item] = await items(a);
    expect(item).toMatchObject({ id, kind: "experience", role: "Engineer", org: "Acme", location: "Remote", end: null });
    expect("bullets" in item && item.bullets.map((b) => b.text)).toEqual(["first", "second", "third"]);
  });

  test("editing keeps the ids of lines that stay, so resumes keep pointing at them", async () => {
    const { alice: a } = await alice();
    const { id, bullets: [b1, b2, b3] } = await addJob(a);
    const resumeId = await newResume(a, [{ itemId: id, bullets: [b1, b3] }]);

    await a.mutation(api.items.save, {
      id,
      data: job({ role: "Senior Engineer" }),
      bullets: [
        { id: b2, text: "two, moved up" },
        { id: b1, text: "one, edited" },
        { id: null, text: "four" },
      ],
    });
    const [item] = await items(a);
    expect(item).toMatchObject({ role: "Senior Engineer" });
    expect("bullets" in item && item.bullets.map((b) => [b.id, b.text])).toEqual([
      [b2, "two, moved up"],
      [b1, "one, edited"],
      [expect.any(String), "four"],
    ]);
    // b3 was deleted, so the resume drops it; b1 stays picked with its new text.
    expect((await resume(a, resumeId)).picks[id].bullets).toEqual([b1]);
  });

  test("an education keeps its major", async () => {
    const { alice: a } = await alice();
    const data = { kind: "education" as const, tags: [], degree: "Bachelor of Science", major: "Computer Science", school: "University of Calgary" };
    await a.mutation(api.items.save, { data, bullets: [] });
    const [item] = await items(a);
    expect(item).toMatchObject(data);
  });

  test("clearing an optional field removes it", async () => {
    const { alice: a } = await alice();
    const { id, bullets } = await addJob(a, ["x"], { location: "Remote" });
    await a.mutation(api.items.save, { id, data: job(), bullets: [{ id: bullets[0], text: "x" }] });
    const [item] = await items(a);
    expect(item).not.toHaveProperty("location");
  });

  test("an item can't change kind", async () => {
    const { alice: a } = await alice();
    const { id } = await addJob(a);
    await expect(a.mutation(api.items.save, { id, data: skill("Go") })).rejects.toThrow("An item can't change kind.");
  });

  test("a line from another item is refused", async () => {
    const { alice: a } = await alice();
    const one = await addJob(a);
    const two = await addJob(a);
    await expect(
      a.mutation(api.items.save, { id: one.id, data: job(), bullets: [{ id: two.bullets[0], text: "stolen" }] }),
    ).rejects.toThrow("A line isn't part of this item.");
  });

  test("lines are capped at 100 per item and 2,000 characters each", async () => {
    const { alice: a } = await alice();
    await expect(
      a.mutation(api.items.save, { data: job(), bullets: Array.from({ length: 101 }, () => ({ id: null, text: "x" })) }),
    ).rejects.toThrow("Keep it to 100 lines.");
    const id = await a.mutation(api.items.save, { data: job(), bullets: [{ id: null, text: "y".repeat(5000) }] });
    const [item] = (await items(a)).filter((i) => i.id === id);
    expect("bullets" in item && item.bullets[0].text).toHaveLength(2000);
  });

  test("kinds without lines never store any", async () => {
    const { alice: a } = await alice();
    const [id] = await a.mutation(api.items.addMany, { items: [{ data: skill("Go"), bullets: ["ignored"] }] });
    expect(await bulletIds(a, id)).toEqual([]);
    expect((await items(a))[0]).not.toHaveProperty("bullets");
  });
});

describe("adding many", () => {
  test("adds every item with its lines", async () => {
    const { alice: a } = await alice();
    const ids = await a.mutation(api.items.addMany, {
      items: [
        { data: job({ role: "A" }), bullets: ["a1", "a2"] },
        { data: { kind: "link", tags: [], label: "GitHub", url: "https://github.com/a" } },
        { data: { kind: "summary", tags: [], label: "Main", text: "Hello" } },
      ],
    });
    expect(ids).toHaveLength(3);
    expect((await items(a)).map((i) => i.kind).sort()).toEqual(["experience", "link", "summary"]);
    expect(await bulletIds(a, ids[0])).toHaveLength(2);
  });

  test("refuses more than 500 at once", async () => {
    const { alice: a } = await alice();
    const many = Array.from({ length: 501 }, (_, i) => ({ data: skill(`S${i}`) }));
    await expect(a.mutation(api.items.addMany, { items: many })).rejects.toThrow("Add at most 500 items at a time.");
    expect(await items(a)).toEqual([]);
  });
});

describe("duplicate", () => {
  test("copies fields and lines into new rows, and isn't on any resume", async () => {
    const { alice: a } = await alice();
    const original = await addJob(a, ["one", "two"]);
    await newResume(a, [{ itemId: original.id }]);
    const copy = await a.mutation(api.items.duplicate, { id: original.id });

    const copied = (await items(a)).find((i) => i.id === copy)!;
    expect(copied).toMatchObject({ role: "Engineer", org: "Acme" });
    const lines = await bulletIds(a, copy);
    expect(lines).toHaveLength(2);
    expect(lines).not.toContain(original.bullets[0]);
    const [r] = (await a.query(api.resumes.list, {}))!;
    expect(Object.keys(r.picks)).toEqual([original.id]);
  });
});

describe("delete and undo", () => {
  test("deleting takes the item off every resume", async () => {
    const { t, alice: a } = await alice();
    const { id } = await addJob(a);
    const r1 = await newResume(a, [{ itemId: id }]);
    const r2 = await newResume(a, [{ itemId: id }]);
    await a.mutation(api.items.remove, { id });
    expect(await items(a)).toEqual([]);
    expect((await resume(a, r1)).picks).toEqual({});
    expect((await resume(a, r2)).picks).toEqual({});
    expect(await t.run((ctx) => ctx.db.query("bullets").collect())).toEqual([]);
  });

  test("undo puts it back on the same resumes with the same lines picked", async () => {
    const { alice: a } = await alice();
    const { id, bullets } = await addJob(a, ["one", "two", "three"]);
    const everyLine = await newResume(a, [{ itemId: id }]);
    const someLines = await newResume(a, [{ itemId: id, bullets: [bullets[0], bullets[2]] }]);

    const removed = await a.mutation(api.items.remove, { id });
    const back = await a.mutation(api.items.restore, { removed });
    const lines = await bulletIds(a, back);

    expect((await resume(a, everyLine)).picks[back]).toEqual({ by: "you" });
    expect((await resume(a, someLines)).picks[back]).toEqual({ by: "you", bullets: [lines[0], lines[2]] });
  });

  test("undo keeps which lines under an AI pick were yours", async () => {
    const { alice: a } = await alice();
    const { id, bullets } = await addJob(a, ["one", "two", "three"]);
    const r = await newResume(a);
    await a.mutation(api.resumes.setPicks, { id: r, picks: [{ itemId: id, by: "ai", bullets: [bullets[0], bullets[2]], yours: [bullets[2]] }] });
    const removed = await a.mutation(api.items.remove, { id });
    const back = await a.mutation(api.items.restore, { removed });
    const lines = await bulletIds(a, back);
    expect((await resume(a, r)).picks[back]).toEqual({ by: "ai", bullets: [lines[0], lines[2]], yours: [lines[2]] });
  });

  test("undo skips resumes deleted in the meantime", async () => {
    const { alice: a } = await alice();
    const { id } = await addJob(a);
    const gone = await newResume(a, [{ itemId: id }]);
    const removed = await a.mutation(api.items.remove, { id });
    await a.mutation(api.resumes.remove, { id: gone });
    await a.mutation(api.items.restore, { removed });
    expect(await a.query(api.resumes.list, {})).toEqual([]);
    expect(await items(a)).toHaveLength(1);
  });
});
