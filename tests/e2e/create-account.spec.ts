import { expect, test } from "@playwright/test";

// Submitting a valid form would create an account and send a real email,
// so these stop at the checks the page makes itself.

test.beforeEach(async ({ page }) => {
  await page.goto("/create-account");
});

test("asks for every field", async ({ page }) => {
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your name. It goes at the top of your resumes.")).toBeVisible();
  await expect(page.getByText("Enter an email address like name@example.com.")).toBeVisible();
  await expect(page.getByText(/Use at least \d+ characters\./)).toBeVisible();
});

test("a short password is caught on its own", async ({ page }) => {
  await page.getByLabel("Full name").fill("Sam Rivera");
  await page.getByLabel("Email").fill("sam@example.com");
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/Use at least \d+ characters\./)).toBeVisible();
  await expect(page.getByText(/Enter your name/)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});

test("a field's message is tied to its input", async ({ page }) => {
  await page.getByRole("button", { name: "Create account" }).click();
  const email = page.getByLabel("Email");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  const describedBy = await email.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`[id="${describedBy}"]`)).toHaveText("Enter an email address like name@example.com.");
});
