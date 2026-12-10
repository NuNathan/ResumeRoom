import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ComposerRoute } from "@/components/composer";
import { ResumesList } from "@/components/resumes-list";
import * as download from "@/lib/download";
import * as store from "@/lib/store";
import type { CoverLetter, Resume } from "@/lib/types";
import { router, search } from "../helpers/dom-setup";
import { appState, experience, resumeOf, skill } from "../helpers/items";
import { renderWithApp, toastAction } from "../helpers/render";

/* The cover letter tab on a resume's page. Writes and downloads are stubbed. */

vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  updateResume: vi.fn(() => Promise.resolve(null)),
  setPicks: vi.fn(() => Promise.resolve(null)),
  startLetter: vi.fn(() => Promise.resolve("started" as const)),
  // What a running run has so far; nothing unless a test says so.
  useAiLive: vi.fn(() => null),
  usePacks: vi.fn(() => []),
}));
vi.mock("@/lib/download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/download")>()),
  downloadLetterPdf: vi.fn(() => Promise.resolve()),
  downloadResumePdf: vi.fn(() => Promise.resolve()),
}));
const updateResume = vi.mocked(store.updateResume);
const startLetter = vi.mocked(store.startLetter);
const useAiLive = vi.mocked(store.useAiLive);
const downloadLetterPdf = vi.mocked(download.downloadLetterPdf);

const job = experience({ role: "Senior Engineer", org: "Fieldnote", lines: ["Led the design system"] });
const go = skill("Go");
const written: CoverLetter = {
  to: "Pat Lee\nAcme",
  greeting: "Dear Pat,",
  body: "I'd like to join Acme.\n\nI led the design system at Fieldnote.",
  closing: "Best,",
};

async function open(over: Partial<Resume> = {}, others: Resume[] = []) {
  const r = resumeOf([job, go], {
    title: "Acme, Frontend",
    target: { role: "Frontend Engineer", company: "Acme", posting: "React and Go.\nRemote." },
    ...over,
  });
  await renderWithApp(<ComposerRoute params={Promise.resolve({ id: r.id })} />, appState([job, go], { resumes: [r, ...others] }));
  return { r, user: userEvent.setup() };
}

const letterTab = () => screen.findByRole("tab", { name: /Cover letter/ });

beforeEach(() => {
  search.params = new URLSearchParams();
  useAiLive.mockReturnValue(null);
});

describe("tabs", () => {
  test("the resume shows first; the letter tab opens the letter and puts it in the address", async () => {
    const { r, user } = await open();
    expect(screen.getByRole("tab", { name: "Resume" }).getAttribute("aria-selected")).toBe("true");
    await user.click(await letterTab());
    expect((await letterTab()).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("No cover letter yet")).toBeTruthy();
    expect(router.replace).toHaveBeenLastCalledWith(`/resumes/${r.id}?tab=letter`, { scroll: false });
    await user.click(screen.getByRole("tab", { name: "Resume" }));
    expect(router.replace).toHaveBeenLastCalledWith(`/resumes/${r.id}`, { scroll: false });
  });

  test("?tab=letter opens on the letter", async () => {
    search.params = new URLSearchParams("tab=letter");
    await open({ letter: written });
    expect((await letterTab()).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Greeting" })).toHaveProperty("value", "Dear Pat,");
  });

  test("the tab shows when a letter has been started", async () => {
    await open({ letter: written });
    expect(within(await letterTab()).getByLabelText("(started)")).toBeTruthy();
  });
});

describe("starting a letter", () => {
  beforeEach(() => {
    search.params = new URLSearchParams("tab=letter");
  });

  test("from a template, built from the job and the resume's picks", async () => {
    const { r, user } = await open();
    await user.click(await screen.findByRole("button", { name: /Start from a template/ }));
    const letter = updateResume.mock.lastCall![1].letter!;
    expect(updateResume.mock.lastCall![0]).toBe(r.id);
    expect(letter).toMatchObject({ to: "Acme", greeting: "Dear Acme hiring team,", closing: "Sincerely," });
    expect(letter.body).toContain("the Frontend Engineer role at Acme");
    expect(letter.body).toContain("as Senior Engineer at Fieldnote, I led the design system.");
    expect(letter.body).toContain("experience with Go");
  });

  test("blank", async () => {
    const { user } = await open();
    await user.click(await screen.findByRole("button", { name: /Start blank/ }));
    expect(updateResume.mock.lastCall![1]).toEqual({
      letter: { to: "Acme", greeting: "Dear Hiring Manager,", body: "", closing: "Sincerely," },
    });
  });

  test("copied from another application's letter", async () => {
    const other = resumeOf([], { title: "Globex, Designer", letter: written });
    const empty = resumeOf([], { title: "No letter here" });
    const { user } = await open({}, [other, empty]);
    const select = await screen.findByRole("combobox", { name: /copy the letter from/ });
    expect(within(select).queryByRole("option", { name: "No letter here" })).toBeNull();
    await user.selectOptions(select, "Globex, Designer");
    expect(updateResume.mock.lastCall![1]).toEqual({ letter: written });
  });

  test("the preview shows the letter it would start as, and download waits for some words", async () => {
    await open();
    expect((await screen.findAllByText("Dear Hiring Manager,")).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Download letter/ })).toHaveProperty("disabled", true);
  });
});

describe("writing", () => {
  beforeEach(() => {
    search.params = new URLSearchParams("tab=letter");
  });

  test("each field saves the whole letter as you type", async () => {
    const { r, user } = await open({ letter: written });
    await user.type(await screen.findByRole("textbox", { name: "Closing" }), "!");
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { letter: { ...written, closing: "Best,!" } });
    await user.type(screen.getByRole("textbox", { name: "To" }), "X");
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { letter: { ...written, to: "Pat Lee\nAcmeX" } });
  });

  test("counts words and shows the job post on request", async () => {
    const { user } = await open({ letter: written });
    expect(await screen.findByText(/^12 words\./)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Job post" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show job post" }));
    expect(screen.getByLabelText("Job post").textContent).toBe("React and Go.\nRemote.");
  });

  test("warns while [brackets] are left in", async () => {
    await open({ letter: { ...written, body: "I'm applying. [Say why.]" } });
    expect(await screen.findByText(/Some parts are still in \[brackets\]/)).toBeTruthy();
  });

  test("no warning once they're gone", async () => {
    await open({ letter: written });
    await screen.findByRole("textbox", { name: "Letter" });
    expect(screen.queryByText(/still in \[brackets\]/)).toBeNull();
  });

  test("the preview shows it on the page", async () => {
    await open({ letter: written });
    expect((await screen.findAllByText("I led the design system at Fieldnote.")).length).toBeGreaterThan(0);
    // Recipient lines share a paragraph, one per line.
    const to = screen.getAllByText(/Pat Lee/, { selector: "p" })[0];
    expect(to.innerHTML).toBe("Pat Lee<br>Acme");
  });

  test("downloads as its own PDF, in the resume's style", async () => {
    const { user } = await open({ letter: written, template: "modern", paper: "a4" });
    await user.click(await screen.findByRole("button", { name: /Download letter/ }));
    await waitFor(() => expect(downloadLetterPdf).toHaveBeenCalled());
    const [doc, template, paper, filename] = downloadLetterPdf.mock.calls[0];
    expect(doc).toMatchObject({ greeting: "Dear Pat,", to: ["Pat Lee", "Acme"], signature: "Alex Kim" });
    expect([template, paper, filename]).toEqual(["modern", "a4", "alex-kim-acme-frontend-cover-letter.pdf"]);
  });

  test("removing it can be undone", async () => {
    const { r, user } = await open({ letter: written });
    await user.click(await screen.findByRole("button", { name: /Remove cover letter/ }));
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { letter: null });
    await user.click(await toastAction(/Removed the cover letter/));
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { letter: written });
  });

  test("without a job post, says where to add it", async () => {
    await open({ letter: written, target: { role: "Designer", company: "", posting: "" } });
    expect(await screen.findByText(/No job post saved/)).toBeTruthy();
  });
});

describe("writing with AI", () => {
  beforeEach(() => {
    search.params = new URLSearchParams("tab=letter");
  });

  async function openLive(over: Partial<Resume> = {}) {
    const r = resumeOf([job, go], {
      title: "Acme, Frontend",
      target: { role: "Frontend Engineer", company: "Acme", posting: "React and Go." },
      ...over,
    });
    const s = appState([job, go], { resumes: [r] });
    const view = await renderWithApp(<ComposerRoute params={Promise.resolve({ id: r.id })} />, s);
    const show = (more: Partial<Resume>) => view.update({ ...s, resumes: [{ ...r, ...more }] });
    return { r, show, user: userEvent.setup() };
  }
  const running = {
    id: "w1",
    task: "letter" as const,
    status: "running" as const,
    plan: ["researching" as const, "writing" as const],
    step: "researching" as const,
    startedAt: Date.now(),
  };

  test("starts with your notes, shows progress, and the new letter can be undone", async () => {
    const consoleError = vi.spyOn(console, "error");
    const { r, show, user } = await openLive();
    await user.type(await screen.findByRole("textbox", { name: /Anything to mention/ }), "I fly their rockets");
    await user.click(screen.getByRole("button", { name: /Write it with AI/ }));
    expect(startLetter).toHaveBeenCalledWith(r.id, "I fly their rockets");
    expect(await screen.findByText("AI is writing your letter")).toBeTruthy();

    await show({ ai: running });
    expect(screen.getByText("Researching Acme")).toBeTruthy();
    await show({ ai: { ...running, step: "writing" } });
    await show({ ai: { ...running, status: "done", step: "writing" }, letter: written });
    expect(screen.getByRole("textbox", { name: "Greeting" })).toHaveProperty("value", "Dear Pat,");
    await user.click(await toastAction(/AI wrote your cover letter/));
    expect(updateResume).toHaveBeenLastCalledWith(r.id, { letter: null });
    // The toast comes after rendering, not during: React logs that as an error.
    expect(consoleError.mock.calls.flat().join(" ")).not.toMatch(/while rendering a different component/);
    consoleError.mockRestore();
  });

  test("shows its thinking, then the letter as it's written, on the page and in the preview", async () => {
    useAiLive.mockReturnValue({
      run: "w1",
      thinking: "",
      letterThinking: "Opening with the rocket launch.",
      letter: { to: "Acme", greeting: "Dear Acme team,", body: "I fly your rockets.\n\nAt Fieldnote I led", closing: "" },
    });
    await openLive({ ai: { ...running, step: "writing" } });
    expect(await screen.findByText(/Opening with the rocket launch/)).toBeTruthy();
    const draft = screen.getByLabelText("The letter so far");
    expect(within(draft).getByText("Dear Acme team,")).toBeTruthy();
    expect(within(draft).getByText("At Fieldnote I led").className).toContain("writing-caret");
    // The preview sheet follows the draft too.
    expect(screen.getAllByText(/I fly your rockets/).length).toBeGreaterThan(1);
  });

  test("follows a letter being written alongside the resume's picks", async () => {
    useAiLive.mockReturnValue({
      run: "t1",
      thinking: "Picking the dashboard work.",
      letterThinking: "Leading with the launch.",
      letter: { to: "Acme", greeting: "Dear Acme team,", body: "I fly", closing: "" },
    });
    const together = { ...running, id: "t1", task: "tailor" as const, plan: ["choosing" as const, "writing" as const] };
    const { show } = await openLive({ ai: { ...together, step: "choosing", alongside: "writing" } });
    // The letter writer's thinking, not the picker's.
    expect(await screen.findByText(/Leading with the launch/)).toBeTruthy();
    expect(screen.queryByText(/Picking the dashboard work/)).toBeNull();
    expect(within(screen.getByLabelText("The letter so far")).getByText("I fly")).toBeTruthy();

    useAiLive.mockReturnValue(null);
    await show({ ai: { ...together, status: "done", step: "writing", letterError: "Claude is busy right now." } });
    expect((await screen.findByRole("alert")).textContent).toContain("Claude is busy right now.");
  });

  test("research done earlier is reused, so it's straight to writing", async () => {
    const companyResearch = { name: "Acme", summary: "Rockets.", values: [], notes: [], sources: [], at: 1 };
    const { user } = await openLive({ companyResearch });
    await user.click(await screen.findByRole("button", { name: /Write it with AI/ }));
    expect(await screen.findByText("Writing your letter")).toBeTruthy();
    expect(screen.queryByText("Researching Acme")).toBeNull();
  });

  test("rewrites a letter you have", async () => {
    const { r, user } = await openLive({ letter: written });
    await user.click(await screen.findByRole("button", { name: /Rewrite with AI/ }));
    await user.click(screen.getByRole("button", { name: /Rewrite it/ }));
    expect(startLetter).toHaveBeenLastCalledWith(r.id, "");
  });

  test("says what went wrong", async () => {
    const { show, user } = await openLive();
    await user.click(await screen.findByRole("button", { name: /Write it with AI/ }));
    await show({ ai: running });
    await show({ ai: { ...running, status: "error", error: "Claude is busy right now." } });
    expect((await screen.findByRole("alert")).textContent).toContain("Claude is busy right now.");
    expect(screen.getByRole("button", { name: /Write it with AI/ })).toBeTruthy();
  });

  test("with no AI applications, the packs window opens and the letter is left alone", async () => {
    startLetter.mockResolvedValueOnce("buy");
    const { user } = await openLive();
    await user.click(await screen.findByRole("button", { name: /Write it with AI/ }));
    expect(await screen.findByRole("dialog", { name: "AI is pay as you go" })).toBeTruthy();
    expect(updateResume).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Write it with AI/ })).toBeTruthy();
  });

  test("without AI on the server, it starts from the template", async () => {
    startLetter.mockResolvedValueOnce("off");
    const { r, user } = await openLive();
    await user.click(await screen.findByRole("button", { name: /Write it with AI/ }));
    expect(await screen.findByText(/AI isn't set up on this server/)).toBeTruthy();
    expect(updateResume.mock.lastCall![0]).toBe(r.id);
    expect(updateResume.mock.lastCall![1].letter!.body).toContain("the Frontend Engineer role at Acme");
  });
});

describe("on the Resumes page", () => {
  test("each resume links to its letter, or to adding one", async () => {
    const withLetter = resumeOf([], { title: "With", letter: written });
    const without = resumeOf([], { title: "Without" });
    await renderWithApp(<ResumesList />, appState([], { resumes: [withLetter, without] }));
    const link = await screen.findByRole("link", { name: "Cover letter for With" });
    expect(link.getAttribute("href")).toBe(`/resumes/${withLetter.id}?tab=letter`);
    expect(screen.getByRole("link", { name: "Add a cover letter for Without" }).getAttribute("href")).toBe(
      `/resumes/${without.id}?tab=letter`,
    );
  });
});
