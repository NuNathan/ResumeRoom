import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Account } from "@/components/account";
import { PackNote, PacksDialog, showPacks } from "@/components/packs";
import { AppContext } from "@/lib/store";
import * as store from "@/lib/store";
import type { Id } from "@/convex/_generated/dataModel";
import type { Billing } from "@/lib/types";
import { router, search } from "../helpers/dom-setup";
import { appState } from "../helpers/items";
import { renderWithApp } from "../helpers/render";

/* The packs of AI applications on the account page, and what the AI buttons say about them. */

vi.mock("convex/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("convex/react")>()),
  useMutation: () => vi.fn(),
}));
vi.mock("@convex-dev/auth/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@convex-dev/auth/react")>()),
  useAuthActions: () => ({ signIn: vi.fn(), signOut: vi.fn() }),
}));
vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  usePacks: vi.fn(),
  usePurchases: vi.fn(() => []),
  startCheckout: vi.fn(() => Promise.resolve()),
  confirmCheckout: vi.fn(() => Promise.resolve(null)),
}));
const usePacks = vi.mocked(store.usePacks);
const usePurchases = vi.mocked(store.usePurchases);
const startCheckout = vi.mocked(store.startCheckout);
const confirmCheckout = vi.mocked(store.confirmCheckout);

const PACKS = [
  { key: "starter", name: "Starter", credits: 50, priceCents: 500, currency: "cad", ready: true },
  { key: "plus", name: "Plus", credits: 100, priceCents: 1000, currency: "cad", ready: true },
  { key: "pro", name: "Pro", credits: 200, priceCents: 2000, currency: "cad", ready: true },
];

const some: Billing = { unlimited: false, credits: 88, creditsBought: 100 };
const usedUp: Billing = { unlimited: false, credits: 0, creditsBought: 100 };

const showAccount = (billing: Billing | null) => renderWithApp(<Account />, appState([], { account: { email: "a@example.com", signUpMethod: "emailPassword", billing } }));
const aiSection = () => screen.getByRole("region", { name: "AI applications" });

describe("the account page", () => {
  test("before buying: the three packs, each a click from checkout", async () => {
    usePacks.mockReturnValue(PACKS);
    const user = userEvent.setup();
    await showAccount(null);
    const packs = within(aiSection()).getAllByRole("listitem");
    expect(packs.map((p) => p.textContent)).toEqual([
      expect.stringMatching(/Starter\$5 CAD50 AI applications, paid once/),
      expect.stringMatching(/Plus\$10 CAD100 AI applications, paid once/),
      expect.stringMatching(/Pro\$20 CAD200 AI applications, paid once/),
    ]);
    expect(aiSection().textContent).toMatch(/no subscription/);
    await user.click(screen.getByRole("button", { name: "Buy Plus" }));
    expect(startCheckout).toHaveBeenCalledWith("plus");
  });

  test("with some left: how many, and more to buy", async () => {
    usePacks.mockReturnValue(PACKS);
    const user = userEvent.setup();
    await showAccount(some);
    expect(aiSection().textContent).toMatch(/88 left\. Buy more any time/);
    await user.click(within(aiSection()).getByRole("button", { name: "Buy Pro" }));
    expect(startCheckout).toHaveBeenCalledWith("pro");
  });

  test("back from checkout, it adds the pack from the checkout once, then says how many were added", async () => {
    usePacks.mockReturnValue(PACKS);
    confirmCheckout.mockClear();
    confirmCheckout.mockResolvedValueOnce(50);
    router.replace.mockClear();
    search.params = new URLSearchParams("checkout=done&session=cs_1");
    const view = await showAccount(null);
    expect(confirmCheckout).toHaveBeenCalledExactlyOnceWith("cs_1");
    expect(await screen.findByText("Added 50 AI applications. Thanks!")).toBeTruthy();
    expect(router.replace).toHaveBeenCalledWith("/account#ai", { scroll: false });
    await view.update(appState([], { account: { email: "a@example.com", signUpMethod: "emailPassword", billing: { ...some, credits: 50 } } }));
    expect(confirmCheckout).toHaveBeenCalledTimes(1);
    search.params = new URLSearchParams();
  });

  test("back from a checkout refunded before it was added, it says nothing was added", async () => {
    usePacks.mockReturnValue(PACKS);
    confirmCheckout.mockResolvedValueOnce(0);
    search.params = new URLSearchParams("checkout=done&session=cs_1");
    await showAccount(null);
    expect(await screen.findByText("That payment was refunded, so it didn't add any AI applications.")).toBeTruthy();
    search.params = new URLSearchParams();
  });

  test.each([
    ["Stripe hasn't confirmed yet", () => confirmCheckout.mockResolvedValueOnce(null), "Thanks! Your AI applications are added as soon as Stripe confirms the payment."],
    ["can't be checked", () => confirmCheckout.mockRejectedValueOnce(new Error("offline")), "Couldn't check the payment just now. Your AI applications are added as soon as Stripe confirms it."],
  ])("back from a checkout that %s, it says the pack is on its way, then shows the balance as it comes", async (_, answer, message) => {
    usePacks.mockReturnValue(PACKS);
    answer();
    router.replace.mockClear();
    search.params = new URLSearchParams("checkout=done&session=cs_1");
    const view = await showAccount(null);
    expect(await screen.findByText(message)).toBeTruthy();
    expect(router.replace).toHaveBeenCalledWith("/account#ai", { scroll: false });
    expect(within(aiSection()).queryByText(/added as soon as Stripe confirms the payment/)).toBeNull();
    // Stripe's webhook adds the pack later: the balance shows.
    await view.update(appState([], { account: { email: "a@example.com", signUpMethod: "emailPassword", billing: { ...some, credits: 50 } } }));
    expect(aiSection().textContent).toMatch(/50 left\./);
    search.params = new URLSearchParams();
  });

  test("packs that aren't set up in Stripe can't be bought", async () => {
    usePacks.mockReturnValue(PACKS.map((p) => ({ ...p, ready: false })));
    await showAccount(null);
    expect(within(aiSection()).getByText("AI applications aren't on sale yet.")).toBeTruthy();
  });

  test("past purchases, with Stripe's receipts", async () => {
    usePacks.mockReturnValue(PACKS);
    const bought = [
      { id: "p3" as Id<"purchases">, paidAt: Date.UTC(2026, 11, 9, 12), packName: "Pro", credits: 0, amountCents: 2000, currency: "cad", receiptUrl: "https://pay.stripe.com/r/3", refunded: "full" as const },
      { id: "p2" as Id<"purchases">, paidAt: Date.UTC(2026, 11, 5, 12), packName: "Plus", credits: 50, amountCents: 1000, currency: "cad", receiptUrl: null, refunded: "partial" as const },
      { id: "p1" as Id<"purchases">, paidAt: Date.UTC(2026, 11, 1, 12), packName: "Starter", credits: 50, amountCents: 500, currency: "cad", receiptUrl: null, refunded: null },
    ];
    usePurchases.mockReturnValue(bought);
    await showAccount(some);
    const list = within(aiSection()).getAllByRole("listitem").slice(PACKS.length);
    expect(list.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/Pro, refunded\$20 CADReceipt$/),
      expect.stringMatching(/Plus, 50 AI applications \(partly refunded\)\$10 CAD$/),
      expect.stringMatching(/Starter, 50 AI applications\$5 CAD$/),
    ]);
    expect(within(list[0]).getByRole("link", { name: "Receipt" }).getAttribute("href")).toBe("https://pay.stripe.com/r/3");
    usePurchases.mockReturnValue([]);
  });

  test("unlimited needs nothing bought", async () => {
    usePacks.mockReturnValue(PACKS);
    await showAccount({ unlimited: true, credits: 0, creditsBought: 0 });
    expect(aiSection().textContent).toMatch(/Unlimited AI on this account/);
    expect(within(aiSection()).queryByRole("button", { name: /Buy/ })).toBeNull();
  });
});

describe("next to the AI buttons", () => {
  test.each<[Billing | null | undefined, string]>([
    [undefined, ""],
    [{ ...some, unlimited: true }, ""],
    [null, "AI is pay as you go. See prices"],
    [some, "88 AI applications left."],
    [{ ...some, credits: 1 }, "1 AI application left."],
    [usedUp, "No AI applications left. Buy more"],
  ])("%j", async (billing, text) => {
    await renderWithApp(
      <div data-testid="note">
        <PackNote billing={billing} />
      </div>,
      appState([]),
    );
    expect(screen.getByTestId("note").textContent).toBe(text);
  });

  test("See prices opens the packs", async () => {
    usePacks.mockReturnValue(PACKS);
    const user = userEvent.setup();
    await renderWithApp(<PackNote billing={null} />, appState([]));
    await user.click(screen.getByRole("button", { name: "See prices" }));
    expect(screen.getByRole("dialog", { name: "AI is pay as you go" })).toBeTruthy();
  });
});

describe("the packs window, when there's no AI to use", () => {
  const openWith = async (billing: Billing | null) => {
    await renderWithApp(<div />, appState([], { account: { email: "a@example.com", signUpMethod: "emailPassword", billing } }));
    act(() => showPacks());
    return screen.getByRole("dialog");
  };

  test("never bought: the packs, each a click from checkout", async () => {
    usePacks.mockReturnValue(PACKS);
    const user = userEvent.setup();
    const dialog = await openWith(null);
    expect(within(dialog).getByRole("heading", { name: "AI is pay as you go" })).toBeTruthy();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    await user.click(within(dialog).getByRole("button", { name: "Buy Pro" }));
    expect(startCheckout).toHaveBeenCalledWith("pro");
    expect(within(dialog).getByRole("link", { name: "Purchase terms" }).getAttribute("href")).toBe("/terms#purchases");
  });

  test("used up: says so, with the packs to buy more", async () => {
    usePacks.mockReturnValue(PACKS);
    const dialog = await openWith(usedUp);
    expect(within(dialog).getByRole("heading", { name: "You're out of AI applications" })).toBeTruthy();
    expect(within(dialog).getAllByRole("button", { name: /^Buy / })).toHaveLength(3);
  });

  test("Not now closes it", async () => {
    usePacks.mockReturnValue(PACKS);
    const user = userEvent.setup();
    const dialog = await openWith(null);
    await user.click(within(dialog).getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

test("the packs window doesn't wait for the library to load", async () => {
  // It sits in the app shell, outside the pages' loading boundaries: waiting there would hold
  // up every page, and break rendering on the server.
  await act(async () => {
    render(
      <AppContext value={{ state: null, ready: new Promise(() => {}) }}>
        <p>The page</p>
        <PacksDialog />
      </AppContext>,
    );
  });
  expect(screen.getByText("The page")).toBeTruthy();
});
