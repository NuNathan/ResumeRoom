import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { SortableSections, type SectionBlock } from "@/components/sortable-sections";

/*
 * Folding and reordering on their own. happy-dom doesn't lay pages out, so each <section>
 * is given a 40px-tall box by its place in the list, as a browser would with every
 * section folded (which they are while dragging).
 */

const ROW = 40;

beforeAll(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const i = this.tagName === "SECTION" && this.parentElement ? [...this.parentElement.children].indexOf(this) : 0;
    return { top: i * ROW, height: ROW, bottom: (i + 1) * ROW, left: 0, right: 100, width: 100, x: 0, y: i * ROW, toJSON() {} } as DOMRect;
  });
  HTMLElement.prototype.setPointerCapture ??= () => {};
  window.scrollBy = () => {};
});

const block = <K extends string>(key: K, title: string): SectionBlock<K> => ({
  key,
  title,
  count: "1 of 2",
  content: <p>{title} content</p>,
});

function setup(keys = ["skill", "education", "experience"] as const) {
  const titles = { skill: "Skills", education: "Education", experience: "Experience" };
  const onMove = vi.fn();
  const onPreview = vi.fn();
  const ui = (order: readonly string[]) => (
    <SortableSections
      pinned={[{ ...block("summary", "Summaries"), aside: "Pick one" }]}
      sections={order.map((k) => block(k, titles[k as keyof typeof titles]))}
      onMove={onMove}
      onPreview={onPreview}
    />
  );
  const view = render(ui(keys));
  return { onMove, onPreview, rerender: (order: readonly string[]) => view.rerender(ui(order)), user: userEvent.setup() };
}

const headings = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent?.replace(/1 of 2|Pick one/g, ""));
const handle = (title: string) => screen.getByRole("button", { name: `Move ${title}` });

describe("folding", () => {
  test("every section starts open, and its heading folds and unfolds it", async () => {
    const { user } = setup();
    expect(screen.getByText("Skills content")).toBeTruthy();
    const toggle = within(screen.getByRole("heading", { name: /Skills/ })).getByRole("button");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Skills content")).toBeNull();
    expect(screen.getByText("Education content")).toBeTruthy();
    await user.click(toggle);
    expect(screen.getByText("Skills content")).toBeTruthy();
  });

  test("fold all and unfold all, the header sections included", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Fold all" }));
    expect(screen.queryByText(/content$/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Unfold all" }));
    expect(screen.getAllByText(/content$/)).toHaveLength(4);
  });
});

describe("moving with the keyboard", () => {
  test("arrow keys move a section one place, Home and End to either end", async () => {
    const { onMove, user } = setup();
    handle("Experience").focus();
    await user.keyboard("{ArrowUp}");
    expect(onMove).toHaveBeenLastCalledWith(["skill", "experience", "education"]);
    await user.keyboard("{Home}");
    expect(onMove).toHaveBeenLastCalledWith(["experience", "skill", "education"]);
    handle("Skills").focus();
    await user.keyboard("{End}");
    expect(onMove).toHaveBeenLastCalledWith(["education", "experience", "skill"]);
  });

  test("says where it went, and keeps focus on the handle", async () => {
    const { rerender, user } = setup();
    handle("Experience").focus();
    await user.keyboard("{ArrowUp}");
    rerender(["skill", "experience", "education"]); // what the page does once the order is saved
    expect(screen.getByText("Experience moved to position 2 of 3.")).toBeTruthy();
    expect(document.activeElement).toBe(handle("Experience"));
  });

  test("nothing happens past either end", async () => {
    const { onMove, user } = setup();
    handle("Skills").focus();
    await user.keyboard("{ArrowUp}{Home}");
    handle("Experience").focus();
    await user.keyboard("{ArrowDown}{End}");
    expect(onMove).not.toHaveBeenCalled();
  });

  test("header sections have no handle", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Move Summaries" })).toBeNull();
    expect(headings()).toEqual(["Summaries", "Skills", "Education", "Experience"]);
  });
});

describe("dragging", () => {
  const press = (el: HTMLElement, y: number) => fireEvent.pointerDown(el, { button: 0, clientY: y, pointerId: 1 });
  const moveTo = (el: HTMLElement, y: number) => fireEvent.pointerMove(el, { clientY: y, pointerId: 1 });

  test("folds everything, previews the new order, and saves it on release", () => {
    const { onMove, onPreview } = setup();
    const grip = handle("Skills");
    press(grip, 5);
    expect(screen.getByText("Skills content")).toBeTruthy(); // a press alone changes nothing

    moveTo(grip, 15);
    expect(screen.queryByText(/content$/)).toBeNull();
    expect(onPreview).toHaveBeenLastCalledWith(["skill", "education", "experience"]);

    // Past Education's middle (it sits at 40-80) swaps the two.
    moveTo(grip, 70);
    expect(onPreview).toHaveBeenLastCalledWith(["education", "skill", "experience"]);
    // Past Experience's middle (now 80-120) goes to the end.
    moveTo(grip, 110);
    expect(onPreview).toHaveBeenLastCalledWith(["education", "experience", "skill"]);
    expect(headings().slice(1)).toEqual(["Education", "Experience", "Skills"]);
    expect(onMove).not.toHaveBeenCalled();

    fireEvent.pointerUp(grip, { pointerId: 1 });
    expect(onMove).toHaveBeenCalledExactlyOnceWith(["education", "experience", "skill"]);
    expect(onPreview).toHaveBeenLastCalledWith(null);
    expect(screen.getAllByText(/content$/)).toHaveLength(4);
  });

  test("Escape puts it back", () => {
    const { onMove, onPreview } = setup();
    const grip = handle("Skills");
    press(grip, 5);
    moveTo(grip, 15);
    moveTo(grip, 70);
    act(() => {
      fireEvent.keyDown(grip, { key: "Escape" });
    });
    expect(onMove).not.toHaveBeenCalled();
    expect(onPreview).toHaveBeenLastCalledWith(null);
    expect(headings().slice(1)).toEqual(["Skills", "Education", "Experience"]);
  });

  test("dropping where it started saves nothing", () => {
    const { onMove } = setup();
    const grip = handle("Education");
    press(grip, 45);
    moveTo(grip, 55);
    fireEvent.pointerUp(grip, { pointerId: 1 });
    expect(onMove).not.toHaveBeenCalled();
  });
});
