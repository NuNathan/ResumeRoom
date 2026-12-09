import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import { sampleState } from "@/lib/seed";
import { addJob, backend, newResume, signUp, skill, type Client } from "../helpers/convex";

async function alice() {
  const t = backend();
  return { t, alice: await signUp(t, "alice@example.com", "Alice") };
}

const profile = async (as: Client) => (await as.query(api.library.get, {}))!.profile!;

type AddressInput = { id: string | null; label?: string; text: string; isDefault?: boolean };
const save = (as: Client, addresses: AddressInput[], fields: Partial<Record<"name" | "headline" | "email" | "phone", string>> = {}) =>
  as.mutation(api.account.saveProfile, {
    name: "Alice",
    headline: "Engineer",
    email: "alice@example.com",
    phone: "555",
    ...fields,
    addresses: addresses.map((a) => ({ id: a.id as never, label: a.label ?? "", text: a.text, isDefault: !!a.isDefault })),
  });

describe("your details", () => {
  test("are saved, cut to their limits", async () => {
    const { alice: a } = await alice();
    await save(a, [], { name: "n".repeat(500), phone: "1".repeat(500) });
    const p = await profile(a);
    expect(p.name).toHaveLength(200);
    expect(p.phone).toHaveLength(100);
  });

  test("addresses are created, edited, reordered and deleted as a list", async () => {
    const { alice: a } = await alice();
    await save(a, [{ id: null, text: "Portland, OR", label: "Home", isDefault: true }, { id: null, text: "Seattle, WA" }]);
    let p = await profile(a);
    const [home, seattle] = p.addresses.map((x) => x.id);
    expect(p.defaultAddressId).toBe(home);

    await save(a, [{ id: seattle, text: "Seattle, WA 98101", isDefault: true }, { id: home, text: "Portland, OR", label: "Home" }, { id: null, text: "Remote" }]);
    p = await profile(a);
    expect(p.addresses.map((x) => [x.id, x.text])).toEqual([
      [seattle, "Seattle, WA 98101"],
      [home, "Portland, OR"],
      [expect.any(String), "Remote"],
    ]);
    expect(p.defaultAddressId).toBe(seattle);

    await save(a, [{ id: home, text: "Portland, OR" }]);
    p = await profile(a);
    expect(p.addresses.map((x) => x.id)).toEqual([home]);
    expect(p.defaultAddressId).toBe(home); // the first one when none is marked
  });

  test("deleting an address moves resumes that used it to your default, and leaves others", async () => {
    const { alice: a } = await alice();
    await save(a, [{ id: null, text: "Portland", isDefault: true }, { id: null, text: "Seattle" }]);
    const [portland, seattle] = (await profile(a)).addresses.map((x) => x.id);
    const usesSeattle = await newResume(a);
    const noAddress = await newResume(a);
    await a.mutation(api.resumes.update, { id: usesSeattle, addressId: seattle });
    await a.mutation(api.resumes.update, { id: noAddress, addressId: null });

    await save(a, [{ id: portland, text: "Portland", isDefault: true }]);
    const list = (await a.query(api.resumes.list, {}))!;
    expect(list.find((r) => r.id === usesSeattle)!.addressId).toBeUndefined();
    expect(list.find((r) => r.id === noAddress)!.addressId).toBeNull();
  });

  test("at most 50 addresses", async () => {
    const { alice: a } = await alice();
    const many = Array.from({ length: 51 }, (_, i) => ({ id: null, text: `Place ${i}` }));
    await expect(save(a, many)).rejects.toThrow("Keep it to 50 addresses.");
  });
});

describe("clearing your library", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("deletes items, lines, resumes and picks, but keeps your details", async () => {
    const { t, alice: a } = await alice();
    await save(a, [{ id: null, text: "Portland", isDefault: true }]);
    const { id } = await addJob(a);
    const r = await newResume(a, [{ itemId: id }]);
    await a.mutation(api.resumes.setDefault, { id: r });

    await a.mutation(api.account.clearLibrary, {});
    expect((await a.query(api.library.get, {}))!.items).toEqual([]);
    expect(await a.query(api.resumes.list, {})).toEqual([]);
    const p = await profile(a);
    expect(p).toMatchObject({ name: "Alice", defaultResumeId: null });
    expect(p.addresses).toHaveLength(1);
    const left = await t.run(async (ctx) => [
      ...(await ctx.db.query("bullets").collect()),
      ...(await ctx.db.query("picks").collect()),
    ]);
    expect(left).toEqual([]);
  });

  test("a library too big for one go finishes in the background", async () => {
    vi.useFakeTimers();
    const { t, alice: a } = await alice();
    // 4,500 skills: more than one batch of 4,000.
    for (let i = 0; i < 9; i++)
      await a.mutation(api.items.addMany, { items: Array.from({ length: 500 }, (_, j) => ({ data: skill(`S${i}-${j}`) })) });

    await a.mutation(api.account.clearLibrary, {});
    expect((await a.query(api.library.get, {}))!.items.length).toBeGreaterThan(0);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await a.query(api.library.get, {}))!.items).toEqual([]);
  });
});

describe("the sample library", () => {
  test("replaces your library and resumes with the sample's", async () => {
    const { alice: a } = await alice();
    await addJob(a, ["mine"], { role: "My own job" });
    await a.mutation(api.account.loadSample, {});

    const sample = sampleState();
    const lib = (await a.query(api.library.get, {}))!;
    expect(lib.items).toHaveLength(sample.items.length);
    expect(lib.items.some((i) => "role" in i && i.role === "My own job")).toBe(false);
    const resumes = (await a.query(api.resumes.list, {}))!;
    expect(resumes.map((r) => r.title).sort()).toEqual(sample.resumes.map((r) => r.title).sort());
  });

  test("its resumes pick real items and lines from the new library", async () => {
    const { alice: a } = await alice();
    await a.mutation(api.account.loadSample, {});
    const lib = (await a.query(api.library.get, {}))!;
    const itemIds = new Set(lib.items.map((i) => i.id));
    const lineIds = new Set(lib.items.flatMap((i) => ("bullets" in i ? i.bullets.map((b) => b.id) : [])));
    for (const r of (await a.query(api.resumes.list, {}))!) {
      expect(Object.keys(r.picks).length).toBeGreaterThan(0);
      for (const [itemId, p] of Object.entries(r.picks)) {
        expect(itemIds.has(itemId as never)).toBe(true);
        for (const b of p.bullets ?? []) expect(lineIds.has(b)).toBe(true);
      }
    }
    expect(lib.profile!.defaultResumeId).not.toBeNull();
  });

  test("keeps the details you've filled in and fills only the empty ones", async () => {
    const { alice: a } = await alice();
    await save(a, [{ id: null, text: "My place", isDefault: true }], { name: "Alice", headline: "", phone: "" });
    await a.mutation(api.account.loadSample, {});
    const p = await profile(a);
    const s = sampleState().profile;
    expect(p).toMatchObject({ name: "Alice", email: "alice@example.com", headline: s.headline, phone: s.phone });
    expect(p.addresses.map((x) => x.text)).toEqual(["My place"]);
  });

  test("adds the sample addresses when you have none", async () => {
    const { alice: a } = await alice();
    await a.mutation(api.account.loadSample, {});
    const p = await profile(a);
    expect(p.addresses.map((x) => x.text)).toEqual(sampleState().profile.addresses.map((x) => x.text));
    expect(p.defaultAddressId).toBeDefined();
  });

  test("loading it twice doesn't double anything", async () => {
    const { alice: a } = await alice();
    await a.mutation(api.account.loadSample, {});
    await a.mutation(api.account.loadSample, {});
    const sample = sampleState();
    expect((await a.query(api.library.get, {}))!.items).toHaveLength(sample.items.length);
    expect(await a.query(api.resumes.list, {})).toHaveLength(sample.resumes.length);
    expect((await profile(a)).addresses).toHaveLength(sample.profile.addresses.length);
  });
});
