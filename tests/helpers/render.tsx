import { act, render, type RenderResult } from "@testing-library/react";
import { Suspense, type ReactElement } from "react";
import { PacksDialog } from "@/components/packs";
import { Toaster } from "@/components/ui";
import { AppContext, type AppData } from "@/lib/store";
import type { AppState } from "@/lib/types";

function tree(ui: ReactElement, state: AppState) {
  const data: AppData = { state, ready: Promise.resolve(state) };
  return (
    <AppContext value={data}>
      <Suspense fallback={<p>Loading…</p>}>{ui}</Suspense>
      <PacksDialog />
      <Toaster />
    </AppContext>
  );
}

/**
 * Render inside the app's data context, as the app shell provides it, with toasts and the packs
 * window.
 * Pages suspend until their data is ready, so this waits for that.
 */
export async function renderWithApp(ui: ReactElement, state: AppState) {
  let view!: RenderResult;
  await act(async () => {
    view = render(tree(ui, state));
  });
  return {
    ...view,
    /** Show new data, as when Convex pushes an update. */
    async update(next: AppState) {
      await act(async () => view.rerender(tree(ui, next)));
    },
  };
}

/** The action button ("Undo") on the toast that says `message`. Toasts outlive a test. */
export async function toastAction(message: string | RegExp, label = "Undo") {
  const { screen, within } = await import("@testing-library/react");
  const text = await screen.findByText(message);
  return within(text.parentElement!).getByRole("button", { name: label });
}
