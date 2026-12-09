import { expect, test } from "@playwright/test";

test("reset password checks the address first", async ({ page }) => {
  await page.goto("/reset-password");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("Enter the email address you signed up with.")).toBeVisible();
});

test("a sign-up link without a code explains itself", async ({ page }) => {
  await page.goto("/validate-email");
  await expect(page.getByRole("heading", { name: "We couldn't confirm your email" })).toBeVisible();
  await expect(page.getByText(/missing its code/)).toBeVisible();
});

test("a made-up sign-up code is refused", async ({ page }) => {
  await page.goto("/validate-email?code=not-a-real-code");
  await expect(page.getByRole("heading", { name: "We couldn't confirm your email" })).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/validate-email/);
});

test("a made-up reset code is refused", async ({ page }) => {
  await page.goto("/reset-password?code=not-a-real-code");
  await expect(page.getByRole("heading", { name: "This link can't be used" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: "Send a new link" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
});
