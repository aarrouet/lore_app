import { type Page, expect, test } from "@playwright/test";

async function openEarth(page: Page, name: string) {
  await page.goto("/");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Start from").selectOption("earth");
  await page.getByRole("button", { name: "Create world" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

async function setDate(page: Page, text: string) {
  const box = page.getByLabel("Date", { exact: true });
  await box.fill(text);
  await box.press("Enter");
  await expect(page).toHaveURL((url) => url.searchParams.get("at") === text);
}

test("groups: a guild of its kind holds a quarter of Paris by charter, with its own terms", async ({
  page,
}) => {
  await openEarth(page, "Earth groups");
  await setDate(page, "1600");
  const sidebar = page.getByRole("navigation", { name: "Entry types" });
  // Dynasties are Groups of the Family kind now.
  await expect(sidebar.getByRole("link", { name: /^Dynasty/ })).toHaveCount(0);
  await expect(sidebar.getByRole("link", { name: /^Family/ })).toBeVisible();

  await page.getByRole("link", { name: "New entry", exact: true }).click();
  await page.getByRole("combobox", { name: "Type", exact: true }).selectOption("group");
  await page.getByRole("combobox", { name: "Kind", exact: true }).selectOption({ label: "Guild or company" });
  await page.getByLabel("Title", { exact: true }).fill("Drapers of Paris");
  await page.getByLabel("Start").fill("1500");
  await page.getByLabel("End kind").selectOption("unknown");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Drapers of Paris" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Profile" })).toContainText("Guild or company");

  // A landholding inside Paris, which France rules.
  const territory = page.getByRole("region", { name: "Territory" });
  await territory.getByRole("button", { name: "Add territory" }).click();
  await page.getByLabel("Layer", { exact: true }).selectOption("holdings");
  await page.getByRole("combobox", { name: "Place", exact: true }).fill("Paris");
  await page
    .getByRole("option", { name: /^Paris/ })
    .first()
    .click();
  await page.getByLabel("Strength").selectOption("charter");
  await page.getByLabel("Its own laws").check();
  await page.getByLabel("Holds markets and fairs").check();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(territory.getByRole("status")).toContainText("Coverage added.");
  await expect(territory).toContainText("Landholdings");
  await expect(territory).toContainText("charter, its own laws, holds markets and fairs");

  // Members with the guild's ranks.
  const members = page.getByRole("region", { name: "Members" });
  await members.getByRole("button", { name: "Add a member" }).click();
  await page.getByRole("combobox", { name: "Member" }).fill("Galileo");
  await page
    .getByRole("option", { name: /^Galileo Galilei/ })
    .first()
    .click();
  await page.getByLabel("Standing", { exact: true }).fill("Master");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(members).toContainText("Galileo Galilei (Master)");
});
