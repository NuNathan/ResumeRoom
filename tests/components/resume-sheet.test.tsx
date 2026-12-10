import { render, waitFor } from "@testing-library/react";
import { useState } from "react";
import type { SheetSize } from "@/lib/size";
import { describe, expect, test, vi } from "vitest";
import { ScaledSheet, type Fill } from "@/components/resume-sheet";
import { compose } from "@/lib/compose";
import { appState, education, experience, profile, resumeOf } from "../helpers/items";
import { fakeSheetLayout } from "../helpers/layout";

/*
 * The preview, drawn as the pages it prints on. The layout is faked (tests/helpers/layout.ts):
 * the content is 2,000px tall, two US Letter pages.
 */

fakeSheetLayout();

function doc() {
  const jobs = Array.from({ length: 4 }, (_, n) =>
    experience({ role: `Engineer ${n}`, org: `Org ${n}`, lines: Array.from({ length: 6 }, (_, m) => `Line ${n}.${m}`) }),
  );
  return compose(appState(jobs, { profile: profile() }), resumeOf(jobs));
}

describe("the preview's pages", () => {
  test("content past one page shows on a second sheet, marked when it's past the limit", async () => {
    const onMeasure = vi.fn<(f: Fill) => void>();
    const view = render(<ScaledSheet doc={doc()} template="classic" paper="letter" maxPages={1} onMeasure={onMeasure} />);
    await waitFor(() => expect(view.container.querySelectorAll("article.sheet")).toHaveLength(2));
    expect(view.container.textContent).toContain("Page 2 · past the 1-page limit");
    const last = onMeasure.mock.lastCall![0];
    expect(last.pages).toBe(2);
    expect(last.fill).toBeGreaterThan(1.8);
    // The second page repeats the content for sight only.
    const pages = [...view.container.querySelectorAll("[aria-hidden='true'] article.sheet")];
    expect(pages).toHaveLength(1);
  });

  test("within the limit, the second page isn't marked", async () => {
    const view = render(<ScaledSheet doc={doc()} template="classic" paper="letter" maxPages={2} />);
    await waitFor(() => expect(view.container.querySelectorAll("article.sheet")).toHaveLength(2));
    expect(view.container.textContent).toContain("Page 2");
    expect(view.container.textContent).not.toContain("past the");
  });

  test("a thumbnail shows the first page only", async () => {
    const view = render(<ScaledSheet doc={doc()} template="classic" paper="letter" clip />);
    await waitFor(() => expect(view.container.querySelector("article.sheet")).toBeTruthy());
    expect(view.container.querySelectorAll("article.sheet")).toHaveLength(1);
  });
});

test("education: the degree on the title row, with its dates, and the school on its own line under it", async () => {
  const edu = education({ degree: "Bachelor of Science", major: "Computer Science", school: "University of Calgary", location: "Calgary, AB" });
  const view = render(<ScaledSheet doc={compose(appState([edu], { profile: profile() }), resumeOf([edu]))} template="classic" paper="letter" maxPages={1} />);
  const entry = await waitFor(() => view.container.querySelector("article.sheet .s-entry")!);
  expect(entry.querySelector(".s-row")!.textContent).toMatch(/^Bachelor of Science in Computer Science(?!.*University)/);
  expect(entry.querySelector(".s-under")!.textContent).toBe("University of Calgary");
  expect(entry.querySelector(".s-sub")!.textContent).toBe("Calgary, AB");
  // In that order: the school comes before the location.
  expect([...entry.children].map((c) => c.className)).toEqual(["s-row", "s-under", "s-sub"]);
});

describe("fitting to the pages", () => {
  // Regression: the resume page rebuilt its content on every render and stored each fitted
  // size it was told about, so telling it re-rendered it, which fitted again: "Maximum
  // update depth exceeded".
  test("a page that re-renders with new content on every report doesn't loop", async () => {
    const reports = vi.fn();
    function Page() {
      const [, setSize] = useState<SheetSize | null>(null);
      const fresh = doc(); // a new object every render, as the resume page made it
      return (
        <ScaledSheet
          doc={fresh}
          template="classic"
          paper="letter"
          maxPages={2}
          autoFit
          onFit={(s) => {
            reports(s);
            setSize({ ...s });
          }}
        />
      );
    }
    render(<Page />);
    await waitFor(() => expect(reports).toHaveBeenCalled());
    expect(reports).toHaveBeenCalledTimes(1);
  });
});
