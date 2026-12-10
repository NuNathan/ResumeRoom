import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Account } from "@/components/account";
import { PlanNote, PlansDialog, showPlans } from "@/components/plans";
import { AppContext } from "@/lib/store";
import * as store from "@/lib/store";
import type { Billing } from "@/lib/types";
import { search } from "../helpers/dom-setup";
import { appState } from "../helpers/items";
import { renderWithApp } from "../helpers/render";

/* The plans on the account page, and what the AI buttons say about them. */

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
  usePlans: vi.fn(),
  startCheckout: vi.fn(() => Promise.resolve()),
  openBillingPortal: vi.fn(() => Promise.resolve()),
  confirmCheckout: vi.fn(() => Promise.resolve()),
}));
const usePlans = vi.mocked(store.usePlans);
const startCheckout = vi.mocked(store.startCheckout);
const openBillingPortal = vi.mocked(store.openBillingPortal);
const confirmCheckout = vi.mocked(store.confirmCheckout);

const PLANS = [
  { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500, currency: "cad", ready: true },
  { key: "plus", name: "Plus", runsPerMonth: 100, priceCents: 1000, currency: "cad", ready: true },
  { key: "pro", name: "Pro", runsPerMonth: 200, priceCents: 2000, currency: "cad", ready: true },
];

const paying: Billing = {
  unlimited: false,
  paying: true,
  plan: { key: "plus", name: "Plus" },
  runsPerMonth: 100,
  runsUsed: 12,
  billingDate: Date.UTC(2027, 0, 9, 12),
  status: "active",
  cancelAtPeriodEnd: false,
  customer: true,
};

const showAccount = (billing: Billing | null) => renderWithApp(<Account />, appState([], { account: { email: "a@example.com", signUpMethod: "emailPassword", billing } }));
const planSection = () => screen.getByRole("region", { name: "Plan" });

describe("the account page", () => {
  test("without a plan, the three plans, each a click from checkout", async () => {
    usePlans.mockReturnValue(PLANS);
    const user = userEvent.setup();
    await showAccount(null);
    const plans = within(planSection()).getAllByRole("listitem");
    expect(plans.map((p) => p.textContent)).toEqual([
      expect.stringMatching(/Starter\$5 CAD a month50 AI applications a month/),
      expect.stringMatching(/Plus\$10 CAD a month100 AI applications a month/),
      expect.stringMatching(/Pro\$20 CAD a month200 AI applications a month/),
    ]);
    await user.click(screen.getByRole("button", { name: "Choose Plus" }));
    expect(startCheckout).toHaveBeenCalledWith("plus");
  });

  test("back from checkout, it says the plan is on its way, and starts it from the checkout once", async () => {
    usePlans.mockReturnValue(PLANS);
    search.params = new URLSearchParams("checkout=done&session=cs_1");
    const view = await showAccount(null);
    expect(within(planSection()).getByText(/Your plan starts as soon as Stripe confirms/)).toBeTruthy();
    expect(confirmCheckout).toHaveBeenCalledExactlyOnceWith("cs_1");
    await view.update(appState([], { account: { email: "a@example.com", signUpMethod: "emailPassword", billing: null } }));
    expect(confirmCheckout).toHaveBeenCalledTimes(1);
    search.params = new URLSearchParams();
  });

  test("already on a plan, coming back from checkout confirms nothing", async () => {
    usePlans.mockReturnValue(PLANS);
    confirmCheckout.mockClear();
    search.params = new URLSearchParams("checkout=done&session=cs_1");
    await showAccount(paying);
    expect(confirmCheckout).not.toHaveBeenCalled();
    search.params = new URLSearchParams();
  });

  test("plans that aren't set up in Stripe can't be bought", async () => {
    usePlans.mockReturnValue(PLANS.map((p) => ({ ...p, ready: false })));
    await showAccount(null);
    expect(within(planSection()).getByText("Plans aren't available yet.")).toBeTruthy();
  });

  test("on a plan: what's used, when it starts again, and a way to manage it", async () => {
    usePlans.mockReturnValue(PLANS);
    const user = userEvent.setup();
    await showAccount(paying);
    const section = planSection();
    expect(section.textContent).toMatch(/Plus: 100 AI applications a month/);
    expect(section.textContent).toMatch(/12 of 100 used/);
    expect(section.textContent).toMatch(/Starts again January 9/);
    expect(within(section).getByRole("meter").getAttribute("aria-valuenow")).toBe("12");
    expect(within(section).queryByRole("listitem")).toBeNull();
    await user.click(within(section).getByRole("button", { name: "Manage subscription" }));
    expect(openBillingPortal).toHaveBeenCalled();
  });

  test("a plan that's ending, and one whose payment failed, say so", async () => {
    usePlans.mockReturnValue(PLANS);
    await showAccount({ ...paying, cancelAtPeriodEnd: true, status: "past_due" });
    expect(planSection().textContent).toMatch(/Plan ends January 9/);
    expect(within(planSection()).getByRole("alert").textContent).toMatch(/couldn't take the last payment/);
  });

  test("unlimited needs no plan", async () => {
    usePlans.mockReturnValue(PLANS);
    await showAccount({ ...paying, unlimited: true, paying: false });
    expect(planSection().textContent).toMatch(/Unlimited AI on this account/);
    expect(within(planSection()).queryByRole("button", { name: /Choose/ })).toBeNull();
  });
});

describe("next to the AI buttons", () => {
  test.each<[Billing | null | undefined, string]>([
    [undefined, ""],
    [{ ...paying, unlimited: true }, ""],
    [null, "AI is part of a plan. See plans"],
    [paying, "88 of 100 AI applications left this month."],
    [{ ...paying, runsUsed: 100 }, "No AI applications left this month. See plans"],
  ])("%j", async (billing, text) => {
    await renderWithApp(
      <div data-testid="note">
        <PlanNote billing={billing} />
      </div>,
      appState([]),
    );
    expect(screen.getByTestId("note").textContent).toBe(text);
  });

  test("See plans opens the plans", async () => {
    usePlans.mockReturnValue(PLANS);
    const user = userEvent.setup();
    await renderWithApp(<PlanNote billing={null} />, appState([]));
    await user.click(screen.getByRole("button", { name: "See plans" }));
    expect(screen.getByRole("dialog", { name: "AI is part of a plan" })).toBeTruthy();
  });
});

describe("the plans window, when AI needs a plan", () => {
  const openWith = async (billing: Billing | null) => {
    await renderWithApp(<div />, appState([], { account: { email: "a@example.com", signUpMethod: "emailPassword", billing } }));
    act(() => showPlans());
    return screen.getByRole("dialog");
  };

  test("without a plan: the plans, each a click from checkout, and a way to the account page", async () => {
    usePlans.mockReturnValue(PLANS);
    const user = userEvent.setup();
    const dialog = await openWith(null);
    expect(within(dialog).getByRole("heading", { name: "AI is part of a plan" })).toBeTruthy();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    await user.click(within(dialog).getByRole("button", { name: "Choose Pro" }));
    expect(startCheckout).toHaveBeenCalledWith("pro");
    const link = within(dialog).getByRole("link", { name: "Compare on your account page" });
    expect(link.getAttribute("href")).toBe("/account#plan");
  });

  test("with none left: when they start again, and a way to a bigger plan", async () => {
    usePlans.mockReturnValue(PLANS);
    const user = userEvent.setup();
    const dialog = await openWith({ ...paying, runsUsed: 100 });
    expect(within(dialog).getByRole("heading", { name: "You've used this month's AI applications" })).toBeTruthy();
    expect(dialog.textContent).toMatch(/All 100 in your Plus plan are used\. They start again on January 9\./);
    expect(within(dialog).queryByRole("button", { name: /Choose/ })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Move to a bigger plan" }));
    expect(openBillingPortal).toHaveBeenCalled();
  });

  test("Not now closes it", async () => {
    usePlans.mockReturnValue(PLANS);
    const user = userEvent.setup();
    const dialog = await openWith(null);
    await user.click(within(dialog).getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

test("the plans window doesn't wait for the library to load", async () => {
  // It sits in the app shell, outside the pages' loading boundaries: waiting there would hold
  // up every page, and break rendering on the server.
  await act(async () => {
    render(
      <AppContext value={{ state: null, ready: new Promise(() => {}) }}>
        <p>The page</p>
        <PlansDialog />
      </AppContext>,
    );
  });
  expect(screen.getByText("The page")).toBeTruthy();
});
