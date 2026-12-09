import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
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
}));
const createResume = vi.mocked(store.createResume);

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
});

describe("with a default resume", () => {
  test("choosing yourself copies its picks, style, paper and section order", async () => {
    const user = await open(main);
    expect(screen.getByText(/its picks, style and section order/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Choose myself/ }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    expect(createResume.mock.calls[0][0]).toMatchObject({
      template: "modern",
      paper: "a4",
      sections: ["experience", "project", "skill"],
      picks: { [job.id]: { by: "you" } },
    });
    expect(router.push).toHaveBeenCalledWith("/resumes/new-id");
  });

  test("letting AI choose keeps its layout but not its picks", async () => {
    const user = await open(main);
    await user.click(screen.getByRole("button", { name: /Let AI choose/ }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    const input = createResume.mock.calls[0][0];
    expect(input).toMatchObject({ template: "modern", paper: "a4", sections: ["experience", "project", "skill"] });
    expect(input.picks).toBeUndefined();
    expect(router.push).toHaveBeenCalledWith("/resumes/new-id?pick=ai");
  });

  test("a blank page keeps its layout too", async () => {
    const user = await open(main);
    await user.click(screen.getByRole("button", { name: "Start with a blank page instead" }));
    await waitFor(() => expect(createResume).toHaveBeenCalled());
    expect(createResume.mock.calls[0][0]).toMatchObject({ sections: ["experience", "project", "skill"] });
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
