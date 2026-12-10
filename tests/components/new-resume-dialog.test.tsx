import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { NewResumeDialog } from "@/components/new-resume-dialog";
import * as store from "@/lib/store";
import type { Resume } from "@/lib/types";
import { router } from "../helpers/dom-setup";
import { appState, experience, resumeOf, skill } from "../helpers/items";
import { renderWithApp } from "../helpers/render";

/* New resumes start from your default resume: its layout always, its picks when you choose yourself. */

vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  createResume: vi.fn(() => Promise.resolve("new-id")),
  startReadJob: vi.fn(() => Promise.resolve("started" as const)),
  startLetter: vi.fn(() => Promise.resolve("started" as const)),
}));
const createResume = vi.mocked(store.createResume);
const startReadJob = vi.mocked(store.startReadJob);
const startLetter = vi.mocked(store.startLetter);

const job = experience({ role: "Engineer", org: "Acme" });
const go = skill("Go");

async function open(defaultResume?: Resume) {
  const resumes = defaultResume ? [defaultResume] : [];
  await renderWithApp(
    <NewResumeDialog open onClose={vi.fn()} />,
    appState([job, go], { resumes, defaultResumeId: defaultResume?.id ?? null }),
  );
  const user = userEvent.setup();
  await user.type(await screen.findByRole("textbox", { name: "Job title" }), "Designer");
  return user;
}

const main = resumeOf([job], {
  title: "Main",
  template: "modern",
  paper: "a4",
  sections: ["experience", "project", "skill"],
  hideContact: ["phone"],
});

describe("with a default resume", () => {
  test("choosing yourself copies its picks, style, paper, section order and hidden contact details", async () => {
    const user = await open(main);
    expect(screen.getByText(/its picks, style, section order and contact details/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Choose myself/ }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    expect(createResume.mock.calls[0][0]).toMatchObject({
      template: "modern",
      paper: "a4",
      sections: ["experience", "project", "skill"],
      hideContact: ["phone"],
      picks: { [job.id]: { by: "you" } },
    });
    expect(router.push).toHaveBeenCalledWith("/resumes/new-id");
  });

  test("letting AI choose keeps its layout but not its picks", async () => {
    const user = await open(main);
    await user.click(screen.getByRole("button", { name: /Let AI choose/ }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    const input = createResume.mock.calls[0][0];
    expect(input).toMatchObject({ template: "modern", paper: "a4", sections: ["experience", "project", "skill"], hideContact: ["phone"] });
    expect(input.picks).toBeUndefined();
    expect(router.push).toHaveBeenCalledWith("/resumes/new-id?pick=ai");
  });

  test("a blank page keeps its layout too", async () => {
    const user = await open(main);
    await user.click(screen.getByRole("button", { name: "Start with a blank page instead" }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    expect(createResume.mock.calls[0][0]).toMatchObject({ sections: ["experience", "project", "skill"], hideContact: ["phone"] });
    expect(createResume.mock.calls[0][0].picks).toBeUndefined();
  });
});

test("without a default resume, the order is left to the default", async () => {
  const user = await open();
  await user.click(screen.getByRole("button", { name: /Choose myself/ }));
  await waitFor(() => expect(createResume).toHaveBeenCalled());
  const input = createResume.mock.calls[0][0];
  expect(input.sections).toBeUndefined();
  expect(input.picks).toBeDefined(); // your recent work, picked for you
});

describe("from a link to the job post", () => {
  async function openEmpty() {
    await renderWithApp(<NewResumeDialog open onClose={vi.fn()} />, appState([job, go]));
    const user = userEvent.setup();
    await user.type(await screen.findByRole("textbox", { name: /Link to the job post/ }), "jobs.acme.com/42");
    return user;
  }

  test("AI can start with just the link: it reads the title off the post", async () => {
    const user = await openEmpty();
    await user.click(screen.getByRole("button", { name: /Let AI choose/ }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    expect(createResume.mock.lastCall![0]).toMatchObject({
      title: "New application",
      target: { role: "", company: "", posting: "", url: "jobs.acme.com/42" },
    });
  });

  test("choosing yourself reads the post straight away, so the summary is there when you get to it", async () => {
    createResume.mockClear();
    const user = await openEmpty();
    await user.click(screen.getByRole("button", { name: /Choose myself/ }));
    await waitFor(() => expect(startReadJob).toHaveBeenCalledWith("new-id"));
    expect(createResume.mock.lastCall![0].target).toMatchObject({ url: "jobs.acme.com/42" });
  });

  test("letting AI choose doesn't read it separately: the run reads it first", async () => {
    startReadJob.mockClear();
    const user = await openEmpty();
    await user.click(screen.getByRole("button", { name: /Let AI choose/ }));
    await waitFor(() => expect(router.push).toHaveBeenLastCalledWith("/resumes/new-id?pick=ai"));
    expect(startReadJob).not.toHaveBeenCalled();
  });
});

test("with neither a job title nor a link, it asks for one", async () => {
  createResume.mockClear();
  await renderWithApp(<NewResumeDialog open onClose={vi.fn()} />, appState([job, go]));
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /Choose myself/ }));
  expect(await screen.findByText(/Add the job title you're applying for, or a link/)).toBeTruthy();
  expect(createResume).not.toHaveBeenCalled();
});

describe("pages and the cover letter", () => {
  beforeEach(() => {
    createResume.mockClear();
    startReadJob.mockClear();
    startLetter.mockClear();
  });

  test("the page limit starts at your default resume's and can be changed", async () => {
    const user = await open({ ...main, maxPages: 2 });
    await user.type(screen.getByRole("textbox", { name: "Job post" }), "React work");
    const pages = screen.getByRole("radiogroup", { name: "Pages" });
    expect(screen.getByRole("radio", { name: "2" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText(/picks what fits on 2 pages/)).toBeTruthy();
    await user.click(within(pages).getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /Let AI choose/ }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    expect(createResume.mock.lastCall![0]).toMatchObject({ maxPages: 1 });
  });

  test("without a default resume, it's one page", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: /Choose myself/ }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    expect(createResume.mock.lastCall![0]).toMatchObject({ maxPages: 1 });
  });

  test("letting AI choose writes the letter alongside, on the resume page", async () => {
    const user = await open(main);
    await user.type(screen.getByRole("textbox", { name: "Job post" }), "React work");
    const before = screen.getByRole("button", { name: /Let AI choose/ }).textContent;
    await user.click(screen.getByRole("checkbox", { name: /Also write the cover letter/ }));
    // The choices read the same either way, so they don't change size.
    expect(screen.getByRole("button", { name: /Let AI choose/ }).textContent).toBe(before);
    await user.click(screen.getByRole("button", { name: /Let AI choose/ }));
    await waitFor(() => expect(router.push).toHaveBeenLastCalledWith("/resumes/new-id?pick=ai&letter=1"));
    expect(startLetter).not.toHaveBeenCalled();
  });

  test("choosing yourself writes it straight away from the picks you start with, which reads the post too", async () => {
    await renderWithApp(<NewResumeDialog open onClose={vi.fn()} />, appState([job, go], { resumes: [main], defaultResumeId: main.id }));
    const user = userEvent.setup();
    await user.type(await screen.findByRole("textbox", { name: /Link to the job post/ }), "jobs.acme.com/42");
    await user.click(screen.getByRole("checkbox", { name: /Also write the cover letter/ }));
    await user.click(screen.getByRole("button", { name: /Choose myself/ }));
    await waitFor(() => expect(startLetter).toHaveBeenCalledWith("new-id", ""));
    // One run at a time: the letter's run reads the post first.
    expect(startReadJob).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenLastCalledWith("/resumes/new-id");
    expect(await screen.findByText(/AI is writing your cover letter/)).toBeTruthy();
  });

  test("a blank page gets no letter", async () => {
    const user = await open(main);
    await user.click(screen.getByRole("checkbox", { name: /Also write the cover letter/ }));
    await user.click(screen.getByRole("button", { name: "Start with a blank page instead" }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    expect(startLetter).not.toHaveBeenCalled();
  });
});
