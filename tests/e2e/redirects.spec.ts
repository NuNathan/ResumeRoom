import { expect, test } from "@playwright/test";

test.describe("signed out", () => {
  for (const path of ["/library", "/resumes", "/resumes/some-id", "/account"]) {
    test(`${path} sends you to sign in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/sign-in$/);
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    });
  }

  test("the home page sends you to sign in", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  for (const path of ["/sign-in", "/create-account", "/reset-password", "/validate-email"]) {
    test(`${path} stays open`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    });
  }
});
