import { expect, test } from "@playwright/test";

test("the app opens and talks to the server", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Lore app" })).toBeVisible();
  await expect(page.getByTestId("health")).toHaveText(/^ok/);
});

test("the Earth preview follows the year", async ({ page }) => {
  await page.goto("/");
  const year = page.getByLabel("Year", { exact: true });
  await year.fill("1453");
  await expect(page.getByTestId("alive")).toContainText("Mehmed II");
  await expect(page.getByTestId("events")).toContainText("Fall of Constantinople");
  await year.fill("1750");
  await expect(page.getByTestId("states")).toContainText("Kingdom of Great Britain");
  await year.fill("-44");
  await expect(page.getByTestId("alive")).toContainText("Julius Caesar");
});
