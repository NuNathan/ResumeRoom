import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ComposerRoute } from "@/components/composer";
import * as store from "@/lib/store";
import type { AppState, Resume } from "@/lib/types";
import { router, search } from "../helpers/dom-setup";
import { SECTION_ORDER } from "@/lib/kinds";
import { appState, education, experience, profile, resumeOf, skill, summary } from "../helpers/items";
import { renderWithApp, toastAction } from "../helpers/render";

/*
 * The resume page. Store writes are stubbed so we can check exactly what the page asks
 * Convex to change; the backend side of each write is covered in tests/convex.
 */

vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  updateResume: vi.fn(() => Promise.resolve(null)),
  setPicks: vi.fn(() => Promise.resolve(null)),
}));

const updateResume = vi.mocked(store.updateResume);
const setPicks = vi.mocked(store.setPicks);

const job = experience({ role: "Senior Engineer", org: "Fieldnote", lines: ["Led the design system", "Cut load time", "Mentored three"] });
const oldJob = experience({ role: "Web Developer", org: "Cascade", start: "2015-01", end: "2018-01", lines: ["Built storefront"] });
const go = skill("Go");
const ts = skill("TypeScript");
const intro = summary("I build fast, accessible UI.", "Frontend");
const other = summary("I build reliable backends.", "Backend");
const school = education();

async function setup(resume: Partial<Resume> = {}, state: Partial<AppState> = {}) {
  const items = [intro, other, job, oldJob, go, ts, school];
  const r = resumeOf([job, go], {
    title: "Frontend roles",
    target: { role: "Frontend Engineer", company: "Acme", posting: "React and TypeScript" },
    ...resume,
  });
  const s = appState(items, {
    resumes: [r],
    profile: profile(),
    ...state,
  });
  const view = await renderWithApp(<ComposerRoute params={Promise.resolve({ id: r.id })} />, s);
  return { r, s, view, user: userEvent.setup() };
}

beforeEach(() => {
  search.params = new URLSearchParams();
});

describe("settings write only what changed", () => {
  // The bug behind "Object is missing the required field `target`" was on the server, but the
  // page must also send just the one field, so a slow write can't undo a newer one.
  test("paper", async () => {
    const { r, user } = await setup();
    await user.click(await screen.findByRole("radio", { name: "A4" }));
    expect(updateResume).toHaveBeenCalledExactlyOnceWith(r.id, { paper: "a4" });
  });

  test("style", async () => {
    const { r, user } = await setup();
    await user.click(await screen.findByRole("radio", { name: "Modern" }));
    expect(updateResume).toHaveBeenCalledExactlyOnceWith(r.id, { template: "modern" });
  });

  test("there's no address setting any more", async () => {
    await setup();
    await screen.findByRole("radio", { name: "A4" });
    expect(screen.queryByRole("combobox", { name: /Address/ })).toBeNull();
  });

  test("title, as you type", async () => {
    const { r, user } = await setup({ title: "" });
    await user.type(await screen.findByRole("textbox", { name: "Resume name" }), "Hi");
    expect(updateResume).toHaveBeenNthCalledWith(1, r.id, { title: "H" });
    expect(updateResume).toHaveBeenNthCalledWith(2, r.id, { title: "i" }); // the input shows saved data; it's stubbed here
  });

  test("the job post sends the whole target", async () => {
    const { r, user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Edit job post" }));
    await user.type(screen.getByRole("textbox", { name: "Company" }), "!");
    expect(updateResume).toHaveBeenLastCalledWith(r.id, {
      target: { role: "Frontend Engineer", company: "Acme!", posting: "React and TypeScript" },
    });
  });

  test("a failed save says so", async () => {
    updateResume.mockRejectedValueOnce(Object.assign(new Error("x"), { data: "That no longer exists." }));
    const { user } = await setup();
    await user.click(await screen.findByRole("radio", { name: "A4" }));
    expect(await screen.findByText("That no longer exists.")).toBeTruthy();
  });
});

describe("section order", () => {
  /** Section headings in the list on the left, and on the page preview. */
  const listed = () =>
    screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent?.match(/^(Summaries|Skills|Education|Experience|Links)/)?.[0]);
  const printed = () =>
    screen
      .getAllByRole("heading", { level: 2, hidden: true }) // the page stays hidden until it has measured itself
      .map((h) => h.textContent)
      .filter((t) => ["Skills", "Education", "Experience"].includes(t ?? ""));

  test("starts with skills, then education, then experience; the summary stays on top", async () => {
    await setup();
    await screen.findByRole("button", { name: "Move Experience" });
    expect(listed()).toEqual(["Summaries", "Skills", "Education", "Experience"]);
    expect(printed()).toEqual(["Skills", "Experience"]); // only what's picked prints
    expect(screen.queryByRole("button", { name: "Default order" })).toBeNull();
  });

  test("the list and the page follow the resume's own order", async () => {
    await setup({ sections: ["experience", "education", "skill"] });
    await screen.findByRole("button", { name: "Move Experience" });
    expect(listed()).toEqual(["Summaries", "Experience", "Education", "Skills"]);
    expect(printed()).toEqual(["Experience", "Skills"]);
  });

  test("moving a section saves the whole order on the resume", async () => {
    const { r, user } = await setup();
    (await screen.findByRole("button", { name: "Move Experience" })).focus();
    await user.keyboard("{ArrowUp}");
    // Sections with nothing in the library aren't listed; each stays after the one it followed.
    expect(updateResume).toHaveBeenCalledExactlyOnceWith(r.id, {
      sections: ["skill", "experience", "project", "certification", "achievement", "volunteering", "education"],
    });
  });

  test("with only picked items showing, hidden sections keep their place", async () => {
    const { user } = await setup();
    await user.click(await screen.findByRole("checkbox", { name: "Only picked" }));
    expect(listed()).toEqual(["Skills", "Experience"]);
    screen.getByRole("button", { name: "Move Experience" }).focus();
    await user.keyboard("{ArrowUp}");
    const { sections } = updateResume.mock.lastCall![1];
    expect(sections!.indexOf("education")).toBe(sections!.indexOf("skill") + 1);
    expect(sections![0]).toBe("experience");
  });

  test("Default order puts it back, with undo", async () => {
    const custom = ["experience", "skill"] as const;
    const { r, user } = await setup({ sections: [...custom] });
    await user.click(await screen.findByRole("button", { name: "Default order" }));
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { sections: SECTION_ORDER });
    await user.click(await toastAction("Sections back in the default order"));
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { sections: [...custom] });
  });

  test("sections fold, so long ones are out of the way", async () => {
    const { user } = await setup();
    const toggle = within(await screen.findByRole("heading", { name: /Experience/ })).getByRole("button");
    await user.click(toggle);
    expect(screen.queryByRole("button", { name: /Web Developer/ })).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("picking", () => {
  test("shows what's picked, with counts", async () => {
    await setup();
    expect(await screen.findByText(/2 of 7 items picked/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Senior Engineer/, pressed: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Web Developer/, pressed: false })).toBeTruthy();
  });

  test("clicking an item adds it as your pick; clicking again removes it", async () => {
    const { r, user } = await setup();
    await user.click(await screen.findByRole("button", { name: /Web Developer/ }));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, { ...r.picks, [oldJob.id]: { by: "you" } });
    await user.click(screen.getByRole("button", { name: /Senior Engineer/ }));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, { [go.id]: { by: "you" } });
  });

  test("a resume has one summary: picking another replaces it", async () => {
    const { r, user } = await setup({ picks: { [intro.id]: { by: "you" } } });
    await user.click(await screen.findByRole("button", { name: /Backend/ }));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, { [other.id]: { by: "you" } });
  });

  test("lines can be left out one by one, and picking them all again stores 'every line'", async () => {
    const { r, user, view, s } = await setup();
    const lines = await screen.findByRole("list", { name: /Lines for Senior Engineer/ });
    await user.click(within(lines).getByRole("button", { name: /Cut load time/ }));
    const without = [job.bullets[0].id, job.bullets[2].id];
    expect(setPicks).toHaveBeenLastCalledWith(r.id, { ...r.picks, [job.id]: { by: "you", bullets: without } });

    // Convex sends the change back; now pick the line again.
    const next = { ...r, picks: { ...r.picks, [job.id]: { by: "you" as const, bullets: without } } };
    await view.update({ ...s, resumes: [next] });
    await user.click(within(screen.getByRole("list", { name: /Lines for Senior Engineer/ })).getByRole("button", { name: /Cut load time/ }));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, { ...r.picks, [job.id]: { by: "you", bullets: undefined } });
  });

  test("clear all empties the page, with undo", async () => {
    const { r, user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Clear all" }));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, {});
    await user.click(await toastAction("Cleared the page"));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, r.picks);
  });

  test("only picked hides the rest", async () => {
    const { user } = await setup();
    await user.click(await screen.findByRole("checkbox", { name: "Only picked" }));
    expect(screen.queryByRole("button", { name: /Web Developer/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Senior Engineer/ })).toBeTruthy();
  });

  test("an empty library points to the library", async () => {
    await setup({ picks: {} }, { items: [] });
    expect(await screen.findByText("Your library is empty")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Download/ }).hasAttribute("disabled")).toBe(true);
  });
});

describe("letting AI choose", () => {
  test("replaces earlier AI picks, keeps yours, and can be undone", async () => {
    const { r, user } = await setup({ picks: { [go.id]: { by: "you" }, [oldJob.id]: { by: "ai" } } });
    await user.click(await screen.findByRole("button", { name: /Let AI choose/ }));
    expect(await screen.findByText(/Reading the job post/)).toBeTruthy();

    await waitFor(() => expect(setPicks).toHaveBeenCalled(), { timeout: 4000 });
    const [id, picks] = setPicks.mock.calls[0];
    expect(id).toBe(r.id);
    expect(picks[go.id]).toEqual({ by: "you" });
    expect(Object.entries(picks).filter(([k]) => k !== go.id).every(([, p]) => p.by === "ai")).toBe(true);
    expect(picks[ts.id]).toMatchObject({ by: "ai", reason: "Named in the job post" });
    expect(await screen.findByText(/Your own picks were kept/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, r.picks);
  }, 10_000);

  test("works without a job post, picking recent work", async () => {
    const { user } = await setup({ target: { role: "", company: "", posting: "" }, picks: {} });
    await user.click(await screen.findByRole("button", { name: /Let AI choose/ }));
    await waitFor(() => expect(setPicks).toHaveBeenCalled(), { timeout: 4000 });
    const picks = setPicks.mock.calls[0][1];
    expect(picks[job.id]).toMatchObject({ by: "ai" });
    expect(Object.keys(picks).length).toBeGreaterThan(2);
  }, 10_000);

  test("?pick=ai runs it on arrival and cleans the address bar", async () => {
    search.params = new URLSearchParams("pick=ai");
    const { r } = await setup();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/resumes/${r.id}`, { scroll: false }));
    expect(await screen.findByText(/Reading the job post/)).toBeTruthy();
  });
});

test("a resume that's gone says so and links back", async () => {
  const s = appState([job]);
  await renderWithApp(<ComposerRoute params={Promise.resolve({ id: "missing" })} />, s);
  expect(await screen.findByText("This resume doesn't exist")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Back to resumes" }).getAttribute("href")).toBe("/resumes");
});

test("the preview shows the picked content", async () => {
  await setup();
  await act(async () => {});
  expect((await screen.findAllByText("Senior Engineer")).length).toBeGreaterThan(1); // the list and the page
  expect(screen.getAllByText(/Led the design system/).length).toBeGreaterThan(1);
});
