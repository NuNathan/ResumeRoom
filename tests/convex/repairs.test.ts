import { describe, expect, test } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { addJob, bulletIds, newResume, resume, twoPeople } from "../helpers/convex";

describe("moving 'remote' from a job's lines to its location", () => {
  test("the line becomes the location, at the end, and leaves the resumes that picked it", async () => {
    const { t, alice } = await twoPeople();
    const plain = await addJob(alice, ["remote", "Built the API", "Remote team of 12 across three time zones"]);
    const placed = await addJob(alice, ["Hybrid", "Ran the team"], { location: "Toronto, ON" });
    const id = await newResume(alice, [{ itemId: plain.id, bullets: [plain.bullets[0], plain.bullets[1]] }]);

    expect(await t.mutation(internal.repairs.workModeToLocation, {})).toEqual({ moved: 2 });

    const lib = await alice.query(api.library.get, {});
    const byId = (x: string) => lib!.items.find((i) => i.id === x)!;
    expect(byId(plain.id)).toMatchObject({ location: "Remote" });
    expect(byId(placed.id)).toMatchObject({ location: "Toronto, ON · Hybrid" });
    // A sentence that starts with "Remote" is a real line and stays.
    expect(await bulletIds(alice, plain.id)).toEqual([plain.bullets[1], plain.bullets[2]]);
    expect((await resume(alice, id)).picks[plain.id]).toEqual({ by: "you", bullets: [plain.bullets[1]] });

    // Running it again changes nothing.
    expect(await t.mutation(internal.repairs.workModeToLocation, {})).toEqual({ moved: 0 });
  });

  test("a line you added under an AI pick goes from it too, so the resume can still be changed", async () => {
    const { t, alice } = await twoPeople();
    const job = await addJob(alice, ["Built the API", "Ran the team", "remote"]);
    const id = await newResume(alice);
    const [built, , remote] = job.bullets;
    await alice.mutation(api.resumes.setPicks, { id, picks: [{ itemId: job.id, by: "ai", bullets: [built, remote], yours: [remote] }] });

    expect(await t.mutation(internal.repairs.workModeToLocation, {})).toEqual({ moved: 1 });
    expect((await resume(alice, id)).picks[job.id]).toEqual({ by: "ai", bullets: [built] });
    // The resume's picks can still be saved as the page holds them.
    const picks = (await resume(alice, id)).picks;
    await alice.mutation(api.resumes.setPicks, { id, picks: Object.entries(picks).map(([itemId, p]) => ({ itemId: itemId as never, ...p })) });
  });

  test("a line that goes on after the word stays a line", async () => {
    const { t, alice } = await twoPeople();
    const job = await addJob(alice, ["Remote: led a team of 5", "Hybrid – mentored 4 engineers"], { location: "Toronto, ON" });
    expect(await t.mutation(internal.repairs.workModeToLocation, {})).toEqual({ moved: 0 });
    expect(await bulletIds(alice, job.id)).toEqual(job.bullets);
  });
});

describe("an education whose major was read as its school", () => {
  test("the school moves out of the lines, the old school becomes the major", async () => {
    const { t, alice } = await twoPeople();
    const save = (data: object, lines: string[]) =>
      alice.mutation(api.items.save, { data: { kind: "education", tags: [], ...data } as never, bullets: lines.map((text) => ({ id: null, text })) });
    const broken = await save({ degree: "Bachelor of Science (First Class Honours", school: "Computer Science", start: "2022-09", end: "2026-06" }, [
      "University of Calgary, Alberta",
      "Dean's list",
    ]);
    const fine = await save({ degree: "B.S.", school: "State University" }, ["Oregon State University"]);
    const lines = await bulletIds(alice, broken);
    const id = await newResume(alice, [{ itemId: broken, bullets: lines }]);

    expect(await t.mutation(internal.repairs.majorFromSchool, {})).toEqual({ fixed: 1 });

    const lib = await alice.query(api.library.get, {});
    expect(lib!.items.find((i) => i.id === broken)).toMatchObject({
      degree: "Bachelor of Science (First Class Honours)",
      major: "Computer Science",
      school: "University of Calgary",
      location: "Alberta",
    });
    expect(lib!.items.find((i) => i.id === fine)).toMatchObject({ school: "State University" });
    expect(await bulletIds(alice, broken)).toEqual([lines[1]]);
    expect((await resume(alice, id)).picks[broken]).toEqual({ by: "you", bullets: [lines[1]] });

    expect(await t.mutation(internal.repairs.majorFromSchool, {})).toEqual({ fixed: 0 });
  });
});
