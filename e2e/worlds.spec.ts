import { expect, test } from "@playwright/test";

test("the world picker creates, renames, duplicates and deletes worlds", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your worlds" })).toBeVisible();

  await page.getByLabel("Name").fill("Aeloria");
  await page.getByRole("button", { name: "Create world" }).click();
  await expect(page.getByRole("heading", { name: "Aeloria" })).toBeVisible();

  await page.getByRole("link", { name: "◂ Worlds" }).click();
  const card = page.getByTestId("world-card").filter({ hasText: "Aeloria" });
  await card.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("World name").fill("Aeloria Prime");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("link", { name: "Aeloria Prime", exact: true })).toBeVisible();

  const prime = page.getByTestId("world-card").filter({ hasText: "Aeloria Prime" });
  await prime.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.getByRole("link", { name: /Aeloria Prime \(copy\)/ })).toBeVisible();

  const copy = page.getByTestId("world-card").filter({ hasText: "(copy)" });
  await copy.getByRole("button", { name: "Delete" }).click();
  await expect(copy.getByRole("alert")).toContainText("Delete");
  await copy.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByRole("link", { name: /\(copy\)/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Aeloria Prime", exact: true })).toBeVisible();
});

test("a world can be exported and imported back", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Name").fill("Exported");
  await page.getByRole("button", { name: "Create world" }).click();
  await expect(page.getByRole("heading", { name: "Exported" })).toBeVisible();
  await page.getByRole("link", { name: "◂ Worlds" }).click();

  const card = page.getByTestId("world-card").filter({ hasText: "Exported" });
  const download = page.waitForEvent("download");
  await card.getByRole("link", { name: "Export", exact: true }).click();
  const file = await (await download).path();

  await page.getByLabel("Import a world file").setInputFiles(file);
  await expect(page.getByRole("status")).toContainText("Imported");
  await expect(page.getByTestId("world-card").filter({ hasText: "Exported" })).toHaveCount(2);
});
