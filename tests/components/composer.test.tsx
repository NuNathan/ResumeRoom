import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ComposerRoute } from "@/components/composer";
import * as store from "@/lib/store";
import type { AppState, Resume } from "@/lib/types";
import { router, search } from "../helpers/dom-setup";
import { SECTION_ORDER } from "@/lib/kinds";
import { appState, education, experience, profile, resumeOf, skill, summary } from "../helpers/items";
import { renderWithApp, toastAction } from "../helpers/render";
import { fakeSheetLayout } from "../helpers/layout";
import { sizeAt } from "@/lib/size";
import { RUN_TIMEOUT } from "@/convex/aiPlan";

/*
 * The resume page. Store writes are stubbed so we can check exactly what the page asks
 * Convex to change; the backend side of each write is covered in tests/convex.
 */

vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  updateResume: vi.fn(() => Promise.resolve(null)),
  setPicks: vi.fn(() => Promise.resolve(null)),
  // AI isn't set up unless a test says so; then the page matches keywords itself.
  startTailor: vi.fn(() => Promise.resolve("off" as const)),
  startReadJob: vi.fn(() => Promise.resolve("started" as const)),
  // What a running run has so far; nothing unless a test says so.
  useAiLive: vi.fn(() => null),
  usePacks: vi.fn(() => []),
}));

const updateResume = vi.mocked(store.updateResume);
const setPicks = vi.mocked(store.setPicks);
const startTailor = vi.mocked(store.startTailor);
const startReadJob = vi.mocked(store.startReadJob);
const useAiLive = vi.mocked(store.useAiLive);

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
  useAiLive.mockReturnValue(null);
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

  test("the cover letter has its own style, apart from the resume's", async () => {
    search.params = new URLSearchParams("tab=letter");
    const { r, user, view, s } = await setup({ template: "classic", letter: { to: "", greeting: "Hi,", body: "Hello.", closing: "Bye," } });
    const sheet = () => document.querySelector(".sheet")?.getAttribute("data-template");
    await screen.findByRole("radio", { name: "Compact" });
    // Until it has its own, the letter follows the resume.
    expect(screen.getByRole("radio", { name: "Classic" }).getAttribute("aria-checked")).toBe("true");
    expect(sheet()).toBe("classic");
    await user.click(screen.getByRole("radio", { name: "Compact" }));
    expect(updateResume).toHaveBeenCalledExactlyOnceWith(r.id, { letterTemplate: "compact" });

    await view.update({ ...s, resumes: [{ ...r, letterTemplate: "compact" }] });
    expect(sheet()).toBe("compact");
    await user.click(screen.getByRole("tab", { name: /Resume/ }));
    expect(screen.getByRole("radio", { name: "Classic" }).getAttribute("aria-checked")).toBe("true");
    expect(document.querySelector(".sheet")?.getAttribute("data-template")).toBe("classic");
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
    screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent?.match(/^(Summaries|Contact|Skills|Education|Experience|Links)/)?.[0]);
  const printed = () =>
    screen
      .getAllByRole("heading", { level: 2, hidden: true }) // the page stays hidden until it has measured itself
      .map((h) => h.textContent)
      .filter((t) => ["Skills", "Education", "Experience"].includes(t ?? ""));

  test("starts with skills, then education, then experience; the summary and contact details stay on top", async () => {
    await setup();
    await screen.findByRole("button", { name: "Move Experience" });
    expect(listed()).toEqual(["Summaries", "Contact", "Skills", "Education", "Experience"]);
    expect(printed()).toEqual(["Skills", "Experience"]); // only what's picked prints
    expect(screen.queryByRole("button", { name: "Default order" })).toBeNull();
  });

  test("the list and the page follow the resume's own order", async () => {
    await setup({ sections: ["experience", "education", "skill"] });
    await screen.findByRole("button", { name: "Move Experience" });
    expect(listed()).toEqual(["Summaries", "Contact", "Experience", "Education", "Skills"]);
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
    expect(listed()).toEqual(["Contact", "Skills", "Experience"]); // your email and phone are on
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

  describe("lines under an AI pick", () => {
    const [led, cut, mentored] = job.bullets.map((b) => b.id);
    const aiPick = { by: "ai" as const, bullets: [led], reason: "Design system lead" };

    test("a line you add is yours; the item stays the AI's", async () => {
      const { r, user } = await setup({ picks: { [job.id]: aiPick } });
      const lines = await screen.findByRole("list", { name: /Lines for Senior Engineer/ });
      await user.click(within(lines).getByRole("button", { name: /Cut load time/ }));
      expect(setPicks).toHaveBeenLastCalledWith(r.id, { [job.id]: { ...aiPick, bullets: [led, cut], yours: [cut] } });
    });

    test("your lines are highlighted as yours, the AI's as the AI's", async () => {
      await setup({ picks: { [job.id]: { ...aiPick, bullets: [led, cut], yours: [cut] } } });
      const lines = await screen.findByRole("list", { name: /Lines for Senior Engineer/ });
      const by = (name: RegExp) => within(lines).getByRole("button", { name }).querySelector(".hl")!.getAttribute("data-by");
      expect(by(/Cut load time/)).toBe("you");
      expect(by(/Led the design system/)).toBe("ai");
      expect(screen.getByRole("button", { name: /^Senior Engineer/ }).querySelector(".hl")!.getAttribute("data-by")).toBe("ai");
    });

    test("taking your line off again forgets it; taking off the AI's leaves yours", async () => {
      const { r, user, view, s } = await setup({ picks: { [job.id]: { ...aiPick, bullets: [led, cut], yours: [cut] } } });
      let lines = await screen.findByRole("list", { name: /Lines for Senior Engineer/ });
      await user.click(within(lines).getByRole("button", { name: /Cut load time/ }));
      expect(setPicks).toHaveBeenLastCalledWith(r.id, { [job.id]: aiPick });

      await view.update({ ...s, resumes: [{ ...r, picks: { [job.id]: { ...aiPick, bullets: [led, cut], yours: [cut] } } }] });
      lines = screen.getByRole("list", { name: /Lines for Senior Engineer/ });
      await user.click(within(lines).getByRole("button", { name: /Led the design system/ }));
      expect(setPicks).toHaveBeenLastCalledWith(r.id, { [job.id]: { ...aiPick, bullets: [cut], yours: [cut] } });
    });

    test("ticking every line stores 'every line' and remembers which are yours", async () => {
      const { r, user } = await setup({ picks: { [job.id]: { ...aiPick, bullets: [led, cut], yours: [cut] } } });
      const lines = await screen.findByRole("list", { name: /Lines for Senior Engineer/ });
      await user.click(within(lines).getByRole("button", { name: /Mentored three/ }));
      expect(setPicks).toHaveBeenLastCalledWith(r.id, { [job.id]: { ...aiPick, bullets: undefined, yours: [cut, mentored] } });
    });

    test("while AI picks again, your lines stay on the page", async () => {
      useAiLive.mockReturnValue({ run: "run1", thinking: "", picks: [{ itemId: job.id, bullets: [mentored], reason: "Mentoring" }] });
      await setup({
        picks: { [job.id]: { ...aiPick, bullets: [led, cut], yours: [cut] } },
        ai: { id: "run1", task: "tailor", status: "running", plan: ["choosing"], step: "choosing", startedAt: Date.now() },
      });
      const lines = await screen.findByRole("list", { name: /Lines for Senior Engineer/ });
      const on = (name: RegExp) => within(lines).getByRole("button", { name }).getAttribute("aria-pressed");
      expect(on(/Cut load time/)).toBe("true");
      expect(on(/Mentored three/)).toBe("true");
      expect(on(/Led the design system/)).toBe("false");
    });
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

  test("email and phone show under your name until you turn one off", async () => {
    const { r, user, view, s } = await setup();
    const email = await screen.findByRole("button", { name: /alex@example\.com/, pressed: true });
    expect(screen.getByRole("button", { name: /555-0100/, pressed: true })).toBeTruthy();
    expect(document.querySelector(".s-contact")?.textContent).toContain("alex@example.com");
    await user.click(email);
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { hideContact: ["email"] });

    // Convex sends the change back: the page leaves it off, and clicking again shows it.
    await view.update({ ...s, resumes: [{ ...r, hideContact: ["email"] }] });
    expect(screen.getByRole("button", { name: /alex@example\.com/, pressed: false })).toBeTruthy();
    expect(document.querySelector(".s-contact")?.textContent).not.toContain("alex@example.com");
    expect(document.querySelector(".s-contact")?.textContent).toContain("555-0100");
    await user.click(screen.getByRole("button", { name: /alex@example\.com/ }));
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { hideContact: [] });
  });

  test("a contact detail you haven't saved points to where to add it", async () => {
    await setup({}, { profile: profile({ phone: "" }) });
    expect(await screen.findByText(/isn.t in your details/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add it in your library" }).getAttribute("href")).toBe("/library");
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

  test("?pick=ai&letter=1, from the new resume dialog, writes the letter alongside", async () => {
    search.params = new URLSearchParams("pick=ai&letter=1");
    startTailor.mockResolvedValueOnce("started");
    const { r } = await setup();
    await waitFor(() => expect(startTailor).toHaveBeenCalledWith(r.id, true));
    // Its steps include the letter from the start.
    expect(await screen.findByText("Writing your letter")).toBeTruthy();
  });

  test("?pick=ai runs it on arrival and cleans the address bar", async () => {
    search.params = new URLSearchParams("pick=ai");
    const { r } = await setup();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/resumes/${r.id}`, { scroll: false }));
    expect(await screen.findByText(/Reading the job post/)).toBeTruthy();
  });
});

describe("letting the agents choose", () => {
  const jobSummary = {
    source: "https://acme.com/jobs/1",
    summary: "Build Acme's dashboard.",
    responsibilities: ["Ship UI"],
    requirements: ["React at scale"],
    niceToHave: [],
    keywords: ["TypeScript"],
    at: 1,
  };
  const companyResearch = {
    name: "Acme",
    summary: "Acme makes rockets.",
    values: ["Safety first"],
    notes: ["Launched a new rocket in 2026"],
    sources: [{ title: "Acme careers", url: "https://acme.com/careers" }],
    at: 1,
  };
  const tailoring = {
    id: "run1",
    task: "tailor" as const,
    status: "running" as const,
    plan: ["reading" as const, "researching" as const, "choosing" as const],
    step: "researching" as const,
    startedAt: Date.now(),
  };

  test("with no AI applications, the packs window opens and nothing runs", async () => {
    startTailor.mockResolvedValueOnce("buy");
    const { user } = await setup({ target: { role: "Frontend Engineer", company: "Acme", posting: "", url: "https://acme.com/jobs/1" } });
    await user.click(await screen.findByRole("button", { name: /Let AI choose/ }));
    expect(await screen.findByRole("dialog", { name: "AI is pay as you go" })).toBeTruthy();
    expect(screen.queryByText("Reading the job post")).toBeNull();
    expect(screen.getByRole("button", { name: /Let AI choose/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  test("shows each agent's progress live, then what it picked, and can be undone", async () => {
    startTailor.mockResolvedValueOnce("started");
    const { r, s, view, user } = await setup({ target: { role: "Frontend Engineer", company: "Acme", posting: "", url: "https://acme.com/jobs/1" } });
    await user.click(await screen.findByRole("button", { name: /Let AI choose/ }));
    expect(startTailor).toHaveBeenCalledWith(r.id, false);
    expect(await screen.findByText("Reading the job post")).toBeTruthy();

    const at = (ai: Resume["ai"], more: Partial<Resume> = {}) => view.update({ ...s, resumes: [{ ...r, ...more, ai }] });
    await at(tailoring, { jobSummary });
    expect(screen.getByText("Researching Acme")).toBeTruthy();
    expect(screen.getByText(/Choosing from 7 items/)).toBeTruthy();
    expect(screen.getByText(/You can leave this page/)).toBeTruthy();

    await at(
      { ...tailoring, status: "done", step: "choosing", note: "Led with your design system work." },
      { jobSummary, companyResearch, picks: { [job.id]: { by: "ai", reason: "Design system lead" } } },
    );
    expect(await screen.findByText(/AI picked 1 item/)).toBeTruthy();
    expect(screen.getByText(/Led with your design system work/)).toBeTruthy();
    expect(setPicks).not.toHaveBeenCalled(); // the server wrote the picks

    await user.click(screen.getByRole("button", { name: "Job summary" }));
    expect(screen.getByText("React at scale")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "About Acme" }));
    expect(screen.getByText("Safety first")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Acme careers/ }).getAttribute("href")).toBe("https://acme.com/careers");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, r.picks);
  });

  test("when AI switches to Compact, the page shows it as soon as it says so, and undo puts the style back", async () => {
    startTailor.mockResolvedValueOnce("started");
    const { r, s, view, user } = await setup({ template: "modern" });
    const sheet = () => document.querySelector(".sheet")?.getAttribute("data-template");
    await user.click(await screen.findByRole("button", { name: /Let AI choose/ }));
    useAiLive.mockReturnValue({ run: "run1", thinking: "Needs the room.", template: "compact" });
    const choosing = { ...tailoring, plan: ["choosing" as const], step: "choosing" as const };
    await view.update({ ...s, resumes: [{ ...r, ai: choosing }] });
    await waitFor(() => expect(sheet()).toBe("compact"));
    expect(screen.getByRole("radio", { name: "Compact" }).getAttribute("aria-checked")).toBe("true");

    useAiLive.mockReturnValue(null);
    await view.update({ ...s, resumes: [{ ...r, template: "compact", ai: { ...choosing, status: "done", note: "Switched to Compact." } }] });
    expect(await screen.findByText(/Switched to Compact/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(updateResume).toHaveBeenCalledWith(r.id, { template: "modern" });
  });

  test("shows its thinking and its picks as they come in, in place of its earlier ones", async () => {
    useAiLive.mockReturnValue({
      run: "run1",
      thinking: "**Reading the post**\n\nThe post wants React and fast pages.",
      picks: [{ itemId: job.id, bullets: [job.bullets[1].id], reason: "Shows speed work" }],
    });
    const { r } = await setup({
      picks: { [go.id]: { by: "you" }, [oldJob.id]: { by: "ai", reason: "Older pick" } },
      ai: { ...tailoring, plan: ["choosing"], step: "choosing" },
    });
    expect(useAiLive).toHaveBeenCalledWith(r.id, true);
    expect(await screen.findByText(/Its thinking so far/)).toBeTruthy();
    expect(screen.getByText("Reading the post").tagName).toBe("STRONG");
    expect(screen.getByText(/The post wants React and fast pages/)).toBeTruthy();
    expect(screen.getByText("1 item picked so far")).toBeTruthy();

    const row = (name: RegExp) => screen.getByRole("button", { name });
    expect(row(/^Senior Engineer/).getAttribute("aria-pressed")).toBe("true");
    expect(row(/^Senior Engineer/).querySelector('[data-live="true"]')).toBeTruthy();
    expect(screen.getByText(/Shows speed work/)).toBeTruthy();
    expect(row(/^Cut load time/).getAttribute("aria-pressed")).toBe("true");
    expect(row(/^Mentored three/).getAttribute("aria-pressed")).toBe("false");
    // Its earlier pick gives way; yours stays, and isn't marked as coming in.
    expect(row(/^Web Developer/).getAttribute("aria-pressed")).toBe("false");
    expect(row(/^Go$/).getAttribute("aria-pressed")).toBe("true");
    expect(row(/^Go$/).querySelector('[data-live="true"]')).toBeNull();
    expect(setPicks).not.toHaveBeenCalled();
  });

  test("reading and researching show as under way together, with the company the post names", async () => {
    await setup({
      target: { role: "", company: "", posting: "", url: "https://bdo.example/jobs/1" },
      ai: { ...tailoring, step: "reading", alongside: "researching", company: "BDO Canada" },
    });
    expect(await screen.findByText("Researching BDO Canada")).toBeTruthy();
    expect(screen.getAllByLabelText("Working")).toHaveLength(2);
    expect(screen.queryByLabelText("Done")).toBeNull();
  });

  test("before its first pick, the earlier picks stay put", async () => {
    useAiLive.mockReturnValue({ run: "run1", thinking: "Weighing the design system work.", picks: [] });
    await setup({
      picks: { [oldJob.id]: { by: "ai", reason: "Older pick" } },
      ai: { ...tailoring, plan: ["choosing"], step: "choosing" },
    });
    expect(await screen.findByText(/Weighing the design system work/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Web Developer/ }).getAttribute("aria-pressed")).toBe("true");
  });

  test("isn't followed when nothing's running", async () => {
    const { r } = await setup();
    await screen.findByRole("button", { name: /Let AI choose/ });
    expect(useAiLive).toHaveBeenLastCalledWith(r.id, false);
    expect(screen.queryByText(/Its thinking so far/)).toBeNull();
  });

  test("says what went wrong and offers to try again", async () => {
    startTailor.mockResolvedValueOnce("started");
    const { r, s, view, user } = await setup();
    await user.click(await screen.findByRole("button", { name: /Let AI choose/ }));
    const run = { ...tailoring, plan: ["choosing" as const], step: "choosing" as const };
    await view.update({ ...s, resumes: [{ ...r, ai: run }] });
    await view.update({ ...s, resumes: [{ ...r, ai: { ...run, status: "error", error: "Claude is busy right now." } }] });
    expect((await screen.findByRole("alert")).textContent).toContain("Claude is busy right now.");
    expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
  });

  test("an old result isn't shown as news, but what AI found stays a click away", async () => {
    await setup({ jobSummary, companyResearch, ai: { ...tailoring, status: "error", error: "Old failure" } });
    expect(await screen.findByRole("button", { name: /Let AI choose/ })).toBeTruthy();
    expect(screen.queryByText(/Old failure/)).toBeNull();
    expect(screen.getByRole("button", { name: "About Acme" })).toBeTruthy();
  });

  test("a run already going when the page opens shows its progress", async () => {
    await setup({ ai: { ...tailoring, step: "choosing" } });
    expect(await screen.findByText(/Choosing from 7 items in your library/)).toBeTruthy();
  });

  test("a run that died without reporting back doesn't hold the page: AI can be asked again", async () => {
    await setup({ ai: { ...tailoring, step: "choosing", startedAt: Date.now() - RUN_TIMEOUT - 1 } });
    expect(await screen.findByRole("button", { name: /Let AI choose/ })).toBeTruthy();
    expect(screen.queryByText(/Choosing from 7 items in your library/)).toBeNull();
  });

  test("a run that couldn't start leaves nothing to undo", async () => {
    startTailor.mockRejectedValueOnce(new Error("You've used AI a lot today."));
    const { r, s, view, user } = await setup();
    await user.click(await screen.findByRole("button", { name: /Let AI choose/ }));
    await screen.findByText(/Couldn't start AI|used AI a lot today/);
    // A run started elsewhere lands while this page watches: no Undo back to before the failed start.
    const run = { ...tailoring, id: "elsewhere", plan: ["choosing" as const], step: "choosing" as const };
    await view.update({ ...s, resumes: [{ ...r, ai: run }] });
    await view.update({ ...s, resumes: [{ ...r, ai: { ...run, status: "done" } }] });
    await new Promise((done) => setTimeout(done, 50));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  test("a changed company is pointed out", async () => {
    await setup({ jobSummary: { ...jobSummary, note: "The job post is from Globex, not Acme, so the company was changed." } });
    expect(await screen.findByText(/The job post is from Globex, not Acme/)).toBeTruthy();
  });
});

describe("page limit", () => {
  test("is a setting next to paper, and AI is told it", async () => {
    const { r, user } = await setup();
    const pages = await screen.findByRole("radiogroup", { name: "Pages" });
    expect(within(pages).getByRole("radio", { name: "1" }).getAttribute("aria-checked")).toBe("true");
    await user.click(within(pages).getByRole("radio", { name: "2" }));
    expect(updateResume).toHaveBeenCalledExactlyOnceWith(r.id, { maxPages: 2 });
  });

  test("a longer limit shows on the AI button's promise", async () => {
    await setup({ maxPages: 2 });
    expect(await screen.findByText(/keeps it to 2 pages/)).toBeTruthy();
  });
});

describe("size", () => {
  test("fits the pages until a slider is moved, which saves that size by hand", async () => {
    const { r, user } = await setup();
    const fit = await screen.findByRole("checkbox", { name: "Fit to the pages" });
    expect((fit as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    const text = screen.getByRole("slider", { name: /Text size/ });
    fireEvent.change(text, { target: { value: "1.01" } });
    // The page follows at once; the save waits for the slider to settle.
    expect((fit as HTMLInputElement).checked).toBe(false);
    await waitFor(() => expect(updateResume).toHaveBeenCalledWith(r.id, { autoFit: false, size: { font: 1.01, spacing: 1, margin: 1 } }));
    expect(updateResume).toHaveBeenCalledTimes(1);
  });

  test("fitting can be turned back on", async () => {
    const { r, user } = await setup({ autoFit: false, size: { font: 1.1, spacing: 1.2, margin: 0.6 } });
    expect(await screen.findByText("Text 110% · Spacing 120% · Margins 60%")).toBeTruthy();
    await user.click(screen.getByRole("checkbox", { name: "Fit to the pages" }));
    expect(updateResume).toHaveBeenCalledExactlyOnceWith(r.id, { autoFit: true });
  });

  test("reset goes back to the style as designed", async () => {
    const { r, user } = await setup({ autoFit: false, size: { font: 1.1, spacing: 1.2, margin: 0.6 } });
    await user.click(await screen.findByRole("button", { name: "Adjust" }));
    await user.click(screen.getByRole("button", { name: "Reset to the style as designed" }));
    expect(updateResume).toHaveBeenCalledExactlyOnceWith(r.id, { autoFit: false, size: { font: 1, spacing: 1, margin: 1 } });
  });

  describe("with a real layout", () => {
    // Regression: fitting re-rendered the page, which rebuilt the preview's content, which
    // fitted again: "Maximum update depth exceeded". The faked page is two pages tall at every
    // size, so with a one-page limit fitting settles on its tightest.
    fakeSheetLayout();

    test("fits once and saves that size once, without looping", async () => {
      const errors = vi.spyOn(console, "error");
      const { r } = await setup();
      await waitFor(() => expect(updateResume).toHaveBeenCalledWith(r.id, { size: sizeAt(-1) }), { timeout: 2000 });
      await new Promise((done) => setTimeout(done, 800));
      expect(updateResume).toHaveBeenCalledTimes(1);
      expect(errors.mock.calls.flat().join(" ")).not.toMatch(/Maximum update depth/);
    });
  });

  test("isn't offered for the cover letter", async () => {
    search.params = new URLSearchParams("tab=letter");
    await setup({ letter: { to: "Acme", greeting: "Dear team,", body: "Hello.", closing: "Best," } });
    await screen.findByRole("radiogroup", { name: "Style" });
    expect(screen.queryByRole("checkbox", { name: "Fit to the pages" })).toBeNull();
  });
});

describe("writing the cover letter with the picks", () => {
  const together = {
    id: "run2",
    task: "tailor" as const,
    status: "running" as const,
    plan: ["choosing" as const, "writing" as const],
    step: "choosing" as const,
    alongside: "writing" as const,
    startedAt: Date.now(),
  };

  test("starts both at once, shows both, and undo takes both back", async () => {
    startTailor.mockResolvedValueOnce("started");
    const { r, s, view, user } = await setup();
    await user.click(await screen.findByRole("checkbox", { name: /Also write the cover letter/ }));
    await user.click(screen.getByRole("button", { name: /Let AI choose/ }));
    expect(startTailor).toHaveBeenCalledWith(r.id, true);

    const at = (ai: Resume["ai"], more: Partial<Resume> = {}) => view.update({ ...s, resumes: [{ ...r, ...more, ai }] });
    await at(together);
    expect(screen.getByText(/Choosing from 7 items/)).toBeTruthy();
    expect(screen.getByText("Writing your letter")).toBeTruthy();

    // The picks are in; the letter is still coming.
    useAiLive.mockReturnValue({ run: "run2", thinking: "", letterThinking: "Opening with the rockets." });
    const picked = { picks: { [job.id]: { by: "ai" as const, reason: "Design system lead" } } };
    await at({ ...together, step: "writing", alongside: undefined }, picked);
    expect(await screen.findByText(/Your picks are in/)).toBeTruthy();
    expect(screen.getByText(/Opening with the rockets/)).toBeTruthy();

    const letter = { to: "Acme", greeting: "Dear Acme team,", body: "Hi.", closing: "Thanks," };
    await at({ ...together, status: "done", step: "writing", alongside: undefined, note: "Led with design." }, { ...picked, letter });
    expect(await screen.findByText(/It wrote your cover letter too/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(setPicks).toHaveBeenLastCalledWith(r.id, r.picks);
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { letter: null });
  });

  test("the letter is a click away once it's written", async () => {
    const { r, s, view, user } = await setup({ ai: together });
    await view.update({ ...s, resumes: [{ ...r, ai: { ...together, status: "done", step: "writing", alongside: undefined } }] });
    await user.click(await screen.findByRole("button", { name: "Open cover letter" }));
    expect(router.replace).toHaveBeenLastCalledWith(`/resumes/${r.id}?tab=letter`, { scroll: false });
  });

  test("a letter that didn't come says why, and the picks stay", async () => {
    const { r, s, view } = await setup({ ai: together });
    await view.update({
      ...s,
      resumes: [{ ...r, ai: { ...together, status: "done", step: "writing", alongside: undefined, letterError: "Claude is busy right now." } }],
    });
    expect(await screen.findByText(/The cover letter wasn't written: Claude is busy right now/)).toBeTruthy();
    expect(screen.queryByText(/It wrote your cover letter too/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Open cover letter" })).toBeNull();
  });

  test("an existing letter is offered for a rewrite", async () => {
    await setup({ letter: { to: "", greeting: "Hi", body: "Mine", closing: "Bye" } });
    expect(await screen.findByRole("checkbox", { name: /Also rewrite the cover letter/ })).toBeTruthy();
  });
});

describe("reading the job post", () => {
  test("a new link can be read on its own, and shows its progress", async () => {
    startReadJob.mockResolvedValueOnce("started");
    const { r, s, view, user } = await setup({ target: { role: "", company: "", posting: "", url: "https://acme.com/jobs/1" }, picks: {} });
    await user.click(await screen.findByRole("button", { name: /Read job post/ }));
    expect(startReadJob).toHaveBeenCalledWith(r.id);
    await view.update({
      ...s,
      resumes: [{ ...r, ai: { id: "j", task: "job", status: "running", plan: ["reading", "researching"], step: "reading", startedAt: Date.now() } }],
    });
    expect(screen.getByText("Reading the job post")).toBeTruthy();
    expect(screen.getByText(/takes a few seconds/)).toBeTruthy();
  });

  test("nothing to read once it's been read", async () => {
    await setup({
      target: { role: "", company: "", posting: "", url: "https://acme.com/jobs/1" },
      picks: {},
      jobSummary: { source: "https://acme.com/jobs/1", summary: "x", responsibilities: [], requirements: [], niceToHave: [], keywords: [], at: 1 },
    });
    expect(await screen.findByRole("button", { name: /Hide job post/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Read job post/ })).toBeNull();
  });

  test("the job post link is saved with the job", async () => {
    const { r, user } = await setup();
    await user.click(await screen.findByRole("button", { name: /Edit job post/ }));
    await user.type(screen.getByRole("textbox", { name: "Link to the job post" }), "a");
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { target: { ...r.target, url: "a" } });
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
