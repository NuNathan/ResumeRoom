import { describe, expect, test } from "vitest";
import { api } from "@/convex/_generated/api";
import { addJob, job, newResume, noTarget, twoPeople } from "../helpers/convex";

/*
 * Every function takes the user from the session. These check that one person can't
 * read, change or reuse anything of another's, even with its id.
 */

const NOT_YOURS = "That no longer exists.";

describe("one person can't reach another's data", () => {
  test("libraries and resumes are private", async () => {
    const { alice, bob } = await twoPeople();
    const { id } = await addJob(alice);
    await newResume(alice, [{ itemId: id }]);
    expect((await bob.query(api.library.get, {}))!.items).toEqual([]);
    expect(await bob.query(api.resumes.list, {})).toEqual([]);
    expect((await bob.query(api.library.get, {}))!.profile!.name).toBe("Bob Example");
  });

  test("items can't be edited, copied or deleted by someone else", async () => {
    const { alice, bob } = await twoPeople();
    const { id, bullets } = await addJob(alice);
    await expect(bob.mutation(api.items.save, { id, data: job({ role: "Hacked" }) })).rejects.toThrow(NOT_YOURS);
    await expect(bob.mutation(api.items.duplicate, { id })).rejects.toThrow(NOT_YOURS);
    await expect(bob.mutation(api.items.remove, { id })).rejects.toThrow(NOT_YOURS);
    // Nor can Bob attach Alice's lines to his own item.
    const own = await addJob(bob);
    await expect(
      bob.mutation(api.items.save, { id: own.id, data: job(), bullets: [{ id: bullets[0], text: "x" }] }),
    ).rejects.toThrow("A line isn't part of this item.");
    expect((await alice.query(api.library.get, {}))!.items[0]).toMatchObject({ role: "Engineer" });
  });

  test("resumes can't be changed, copied, deleted or made default by someone else", async () => {
    const { alice, bob } = await twoPeople();
    const id = await newResume(alice);
    await expect(bob.mutation(api.resumes.update, { id, title: "Hacked" })).rejects.toThrow(NOT_YOURS);
    await expect(bob.mutation(api.resumes.setPicks, { id, picks: [] })).rejects.toThrow(NOT_YOURS);
    await expect(bob.mutation(api.resumes.duplicate, { id })).rejects.toThrow(NOT_YOURS);
    await expect(bob.mutation(api.resumes.remove, { id })).rejects.toThrow(NOT_YOURS);
    await expect(bob.mutation(api.resumes.setDefault, { id })).rejects.toThrow(NOT_YOURS);
    expect((await alice.query(api.resumes.list, {}))![0].title).toBe("Resume");
  });

  test("someone else's items can't be picked onto your resume", async () => {
    const { alice, bob } = await twoPeople();
    const { id } = await addJob(alice);
    await expect(
      bob.mutation(api.resumes.create, { title: "x", target: noTarget, picks: [{ itemId: id, by: "you" }] }),
    ).rejects.toThrow(NOT_YOURS);
    const bobs = await newResume(bob);
    await expect(bob.mutation(api.resumes.setPicks, { id: bobs, picks: [{ itemId: id, by: "you" }] })).rejects.toThrow(NOT_YOURS);
  });

  test("someone else's address can't go on your resume or into your profile", async () => {
    const { alice, bob } = await twoPeople();
    await alice.mutation(api.account.saveProfile, {
      name: "Alice",
      headline: "",
      email: "",
      phone: "",
      addresses: [{ id: null, label: "Home", text: "1 Secret St", isDefault: true }],
    });
    const address = (await alice.query(api.library.get, {}))!.profile!.addresses[0].id;
    const bobs = await newResume(bob);
    await expect(bob.mutation(api.resumes.update, { id: bobs, addressId: address })).rejects.toThrow(NOT_YOURS);
    await expect(
      bob.mutation(api.resumes.create, { title: "x", target: noTarget, addressId: address }),
    ).rejects.toThrow(NOT_YOURS);
    await expect(
      bob.mutation(api.account.saveProfile, {
        name: "Bob",
        headline: "",
        email: "",
        phone: "",
        addresses: [{ id: address, label: "", text: "mine now", isDefault: true }],
      }),
    ).rejects.toThrow(NOT_YOURS);
    expect((await alice.query(api.library.get, {}))!.profile!.addresses[0].text).toBe("1 Secret St");
  });

  test("restoring someone else's deleted item onto their resume is ignored", async () => {
    const { alice, bob } = await twoPeople();
    const { id } = await addJob(bob);
    const bobsResume = await newResume(bob, [{ itemId: id }]);
    const removed = await bob.mutation(api.items.remove, { id });
    // Alice replays Bob's undo payload: she gets a copy in her library, but Bob's resume is untouched.
    await alice.mutation(api.items.restore, { removed });
    expect((await bob.query(api.resumes.list, {}))!.find((r) => r.id === bobsResume)!.picks).toEqual({});
    expect((await bob.query(api.library.get, {}))!.items).toEqual([]);
  });

  test("clearing your library leaves everyone else's", async () => {
    const { alice, bob } = await twoPeople();
    await addJob(alice);
    await newResume(alice);
    await addJob(bob);
    await bob.mutation(api.account.clearLibrary, {});
    expect((await alice.query(api.library.get, {}))!.items).toHaveLength(1);
    expect(await alice.query(api.resumes.list, {})).toHaveLength(1);
  });
});
