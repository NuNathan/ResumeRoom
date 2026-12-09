import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { ImportDialog } from "@/components/import-dialog";
import * as store from "@/lib/store";
import type { Item, Profile } from "@/lib/types";
import { appState, profile, skill } from "../helpers/items";
import { renderWithApp } from "../helpers/render";

vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  addItems: vi.fn(() => Promise.resolve()),
  updateProfile: vi.fn(() => Promise.resolve()),
}));
const addItems = vi.mocked(store.addItems);
const updateProfile = vi.mocked(store.updateProfile);

const RESUME = `Jane Doe
Product Designer
jane@doe.com | 555-123-4567 | Austin, TX

EXPERIENCE
Senior Product Designer, Acme Corp | Jan 2021 – Present
• Led the redesign of billing
Globex Inc. | Product Designer | 2018 – 2020
• Shipped the mobile app

SKILLS
Figma, Sketch, Go`;

async function open(existing: Item[] = [], me: Partial<Profile> = { name: "", headline: "", email: "", phone: "", addresses: [] }) {
  const onClose = vi.fn();
  const state = appState(existing, { profile: profile(me) });
  await renderWithApp(<ImportDialog open onClose={onClose} existing={existing} />, state);
  return { onClose, user: userEvent.setup({ applyAccept: false }) };
}

async function paste(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.click(screen.getByRole("tab", { name: "Paste text" }));
  await user.click(screen.getByRole("textbox", { name: "Resume text" }));
  await user.paste(text);
  await user.click(screen.getByRole("button", { name: "Pull out items" }));
}

const found = () => screen.findByText(/^Found \d+ items? in/, {}, { timeout: 3000 });
const group = (name: string) => within(screen.getByRole("group", { name }));

describe("pasting a resume", () => {
  test("shows what it found, grouped, with your details to fill in", async () => {
    const { user } = await open([skill("Go")]);
    await paste(user, RESUME);
    expect((await found()).textContent).toMatch(/Found 5 items in pasted text\. 1 is already in your library/);

    const details = group("Your details");
    for (const v of ["Jane Doe", "Product Designer", "jane@doe.com", "555-123-4567", "Austin, TX"]) expect(details.getByText(v)).toBeTruthy();

    const jobs = group("Experience");
    expect(jobs.getByText("Senior Product Designer")).toBeTruthy();
    expect(jobs.getByText("Product Designer")).toBeTruthy();
    expect(jobs.getByText(/Jan 2021 – Present · 1 line/)).toBeTruthy();

    // Skills you already have start unticked.
    const skills = group("Skills");
    expect((skills.getByRole("checkbox", { name: /Figma/ }) as HTMLInputElement).checked).toBe(true);
    expect((skills.getByRole("checkbox", { name: /Go/ }) as HTMLInputElement).checked).toBe(false);
  });

  test("adds only what's ticked, with role and company swapped where you asked", async () => {
    const { user, onClose } = await open();
    await paste(user, RESUME);
    await found();

    const jobs = group("Experience");
    const rows = jobs.getAllByRole("listitem");
    await user.click(within(rows[1]).getByRole("button", { name: "Swap role and company" }));
    expect(within(rows[1]).getByText("Globex Inc.")).toBeTruthy();
    await user.click(within(rows[1]).getByRole("button", { name: "Swap role and company" }));
    await user.click(group("Skills").getByRole("checkbox", { name: /Sketch/ }));
    await user.click(within(rows[0]).getByRole("button", { name: "Swap role and company" }));

    await user.click(screen.getByRole("button", { name: "Add 4 items" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());

    const added = addItems.mock.calls[0][0];
    expect(added.map((i) => (i.kind === "skill" ? i.name : i.kind === "experience" ? `${i.role} @ ${i.org}` : i.kind))).toEqual([
      "Acme Corp @ Senior Product Designer",
      "Product Designer @ Globex Inc.",
      "Figma",
      "Go",
    ]);
    expect(new Set(added.map((i) => i.id)).size).toBe(4);
    expect(await screen.findByText("Added 4 items to your library")).toBeTruthy();
  });

  test("fills in only the details you left ticked, and only the empty ones", async () => {
    const { user } = await open([], { name: "Jane D.", headline: "", email: "", phone: "", addresses: [] });
    await paste(user, RESUME);
    await found();
    const details = group("Your details");
    expect(details.queryByText("Jane Doe")).toBeNull(); // you already have a name
    await user.click(details.getByRole("checkbox", { name: /555-123-4567/ }));
    await user.click(screen.getByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(updateProfile).toHaveBeenCalled());
    const [p, existingIds] = updateProfile.mock.calls[0];
    expect(p).toMatchObject({ name: "Jane D.", headline: "Product Designer", email: "jane@doe.com", phone: "" });
    expect(p.addresses.map((a) => a.text)).toEqual(["Austin, TX"]);
    expect([...existingIds]).toEqual([]);
  });

  test("a failed save keeps the dialog open and says why", async () => {
    addItems.mockRejectedValueOnce(Object.assign(new Error("x"), { data: "Add at most 500 items at a time." }));
    const { user, onClose } = await open([], {});
    await paste(user, RESUME);
    await found();
    await user.click(screen.getByRole("button", { name: /^Add/ }));
    expect(await screen.findByText("Add at most 500 items at a time.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Add/ }).hasAttribute("disabled")).toBe(false);
  });

  test("text with nothing recognisable offers a way forward", async () => {
    const { user } = await open();
    await paste(user, "hello there\nthis is not a resume");
    expect(await screen.findByText(/couldn't find anything to import/, {}, { timeout: 3000 })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Paste text instead" }));
    expect(screen.getByRole("textbox", { name: "Resume text" })).toBeTruthy();
  });

  test("you can untick everything; the button says so", async () => {
    const { user } = await open([], {});
    await paste(user, "SKILLS\nGo");
    await found();
    await user.click(screen.getByRole("checkbox", { name: /Go/ }));
    const add = screen.getByRole("button", { name: "Choose items to add" });
    expect(add.hasAttribute("disabled")).toBe(true);
  });

  test("cancel while reading goes back", async () => {
    const { user } = await open();
    await paste(user, RESUME);
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("tab", { name: "Paste text" })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 1300));
    expect(screen.queryByText(/^Found/)).toBeNull(); // the cancelled read didn't come back
  });
});

describe("uploading a file", () => {
  test("a text file is read and parsed", async () => {
    const { user } = await open();
    await user.upload(screen.getByLabelText(/Drop your resume here/), new File([RESUME], "jane.txt", { type: "text/plain" }));
    expect((await found()).textContent).toMatch(/in jane\.txt/);
    expect(group("Your details").getByText("Jane Doe")).toBeTruthy();
  });

  test("a file it can't read says what to do instead", async () => {
    const { user } = await open();
    await user.upload(screen.getByLabelText(/Drop your resume here/), new File(["x"], "old.doc"));
    expect((await screen.findByRole("alert", {}, { timeout: 3000 })).textContent).toMatch(/can't read DOC files/);
  });

  test("says the file stays on the device", async () => {
    await open();
    expect(screen.getByText(/read on this device and never uploaded/)).toBeTruthy();
  });
});
