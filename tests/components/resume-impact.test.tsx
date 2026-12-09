import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { ItemEditor } from "@/components/item-editor";
import { Library } from "@/components/library";
import { ProfileDialog } from "@/components/profile-dialog";
import { titleList } from "@/components/resume-impact";
import * as store from "@/lib/store";
import { appState, experience, profile, resumeOf, skill } from "../helpers/items";
import { renderWithApp, toastAction } from "../helpers/render";

/*
 * Resumes point at the library, so editing or deleting library data changes saved resumes.
 * Each place that can do that must say which resumes it will change before it does.
 */

vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  saveItem: vi.fn(() => Promise.resolve()),
  deleteItem: vi.fn(() => Promise.resolve(() => Promise.resolve())),
  updateProfile: vi.fn(() => Promise.resolve()),
}));
const saveItem = vi.mocked(store.saveItem);
const deleteItem = vi.mocked(store.deleteItem);
const updateProfile = vi.mocked(store.updateProfile);

const job = experience({ role: "Engineer", org: "Acme", location: "Remote", lines: ["Built it"] });
const loose = skill("Go");
const frontend = resumeOf([job], { title: "Frontend" });
const platform = resumeOf([job], { title: "Platform" });

describe("titleList", () => {
  test.each([
    [[], ""],
    [["A"], "“A”"],
    [["A", "B"], "“A” and “B”"],
    [["A", "B", "C"], "“A”, “B” and “C”"],
    [["A", "B", "C", "D", "E"], "“A”, “B”, “C” and 2 more"],
    [[""], "“Untitled”"],
  ])("%j", (titles, out) => expect(titleList(titles.map((title) => ({ title })))).toBe(out));
});

describe("editing an item", () => {
  const render = (usedOn = [frontend, platform]) =>
    renderWithApp(<ItemEditor item={job} isNew={false} groups={[]} usedOn={usedOn} onClose={vi.fn()} />, appState([job]));

  test("names the resumes it's on, and the save button says it will update them", async () => {
    await render();
    expect(screen.getByRole("note").textContent).toMatch(/This is on 2 of your saved resumes: “Frontend” and “Platform”/);
    expect(screen.getByRole("button", { name: "Save and update 2 resumes" })).toBeTruthy();
  });

  test("an item on no resume saves without a warning", async () => {
    await render([]);
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeTruthy();
  });

  test("clearing a field removes it, rather than saving an empty value", async () => {
    const user = userEvent.setup();
    await render();
    await user.clear(screen.getByRole("textbox", { name: "Location" }));
    await user.click(screen.getByRole("button", { name: "Save and update 2 resumes" }));
    await waitFor(() => expect(saveItem).toHaveBeenCalled());
    const [saved, original] = saveItem.mock.calls[0];
    expect(saved).not.toHaveProperty("location");
    expect(saved).toMatchObject({ id: job.id, role: "Engineer", org: "Acme", end: null });
    expect(original).toBe(job); // so existing lines keep their ids
    expect(await screen.findByText("Saved and updated 2 resumes")).toBeTruthy();
  });

  test("required fields are checked before saving", async () => {
    const user = userEvent.setup();
    await render();
    await user.clear(screen.getByRole("textbox", { name: "Company" }));
    await user.click(screen.getByRole("button", { name: /Save/ }));
    expect(screen.getByText("Add the company.")).toBeTruthy();
    expect(saveItem).not.toHaveBeenCalled();
  });
});

describe("deleting from the library", () => {
  test("something on resumes asks first, and says which", async () => {
    const user = userEvent.setup();
    await renderWithApp(<Library />, appState([job, loose], { resumes: [frontend, platform] }));
    await user.click(screen.getByRole("button", { name: "More actions for Engineer, Acme" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));

    const dialog = await screen.findByRole("dialog", { name: "Delete “Engineer, Acme”?" });
    expect(dialog.textContent).toMatch(/“Frontend” and “Platform”.*also takes it off those resumes/);
    expect(deleteItem).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete and update 2 resumes" }));
    await waitFor(() => expect(deleteItem).toHaveBeenCalledWith(job.id));
    expect(await toastAction("Deleted “Engineer, Acme”")).toBeTruthy();
  });

  test("something on no resume deletes straight away, with undo", async () => {
    const undo = vi.fn(() => Promise.resolve());
    deleteItem.mockResolvedValueOnce(undo);
    const user = userEvent.setup();
    await renderWithApp(<Library />, appState([job, loose], { resumes: [frontend] }));
    await user.click(screen.getByRole("button", { name: "Delete Go" }));
    await waitFor(() => expect(deleteItem).toHaveBeenCalledWith(loose.id));
    await user.click(await toastAction("Deleted “Go”"));
    expect(undo).toHaveBeenCalled();
  });
});

describe("editing your details", () => {
  const me = profile({ addresses: [{ id: "home", label: "", text: "Portland, OR" }, { id: "work", label: "", text: "Seattle, WA" }], defaultAddressId: "home" });

  test("warns that every resume changes, and which lose a removed address", async () => {
    const user = userEvent.setup();
    const usesWork = resumeOf([], { title: "Uses work", addressId: "work" });
    await renderWithApp(<ProfileDialog open onClose={vi.fn()} profile={me} />, appState([], { profile: me, resumes: [usesWork, frontend] }));
    expect(screen.getByRole("button", { name: "Save and update 2 resumes" })).toBeTruthy();

    await user.clear(screen.getByDisplayValue("Seattle, WA"));
    expect(screen.getByRole("note").textContent).toMatch(/“Uses work” uses an address you removed and will switch to your default/);
    await user.click(screen.getByRole("button", { name: "Save and update 2 resumes" }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalled());
    const [p, existing] = updateProfile.mock.calls[0];
    expect(p.addresses.map((a) => a.id)).toEqual(["home"]);
    expect([...existing].sort()).toEqual(["home", "work"]);
  });

  test("a name is required", async () => {
    const user = userEvent.setup();
    await renderWithApp(<ProfileDialog open onClose={vi.fn()} profile={me} />, appState([], { profile: me }));
    await user.clear(screen.getByDisplayValue("Alex Kim"));
    await user.click(screen.getByRole("button", { name: "Save details" }));
    expect(screen.getByText(/Add your name/)).toBeTruthy();
    expect(updateProfile).not.toHaveBeenCalled();
  });
});
