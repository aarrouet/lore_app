import { type Page, expect, test } from "@playwright/test";

/** Each test gets its own copy of the Earth test world. */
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
  // The date lives in the address, so wait until the app has taken it.
  await expect(page).toHaveURL((url) => url.searchParams.get("at") === text);
}

/** Tick or untick "All dates" and wait for the address to follow. */
async function allDates(page: Page, on: boolean) {
  const box = page.getByLabel("All dates");
  await box.click();
  await expect(box).toBeChecked({ checked: on });
  await expect(page).toHaveURL((url) => (url.searchParams.get("all") === "1") === on);
}

/** Open an entry that may not exist at the current date: search with "All dates" on. */
async function openAnyDate(page: Page, query: string, title: string) {
  await allDates(page, true);
  await open(page, query, title);
  await allDates(page, false);
}

async function open(page: Page, query: string, title: string) {
  const search = page.getByRole("combobox", { name: "Search" });
  await search.fill(query);
  await page
    .getByRole("option", { name: new RegExp(`^${title}`) })
    .first()
    .click();
}

test("territory: a place shows its layers, split into parts, and a holder lists its places", async ({
  page,
}) => {
  await openEarth(page, "Earth territory");
  await setDate(page, "1600");
  await open(page, "Hungary", "Hungary");
  const layers = page.getByRole("region", { name: "Layers" });
  await expect(layers).toContainText("Political control");
  await expect(layers).toContainText("Ottoman Empire");
  await expect(layers).toContainText("in Central Hungary");
  await expect(layers).toContainText("in Royal Hungary");
  await expect(layers.getByTestId("zone")).toHaveCount(2);

  // A city with nothing of its own shows what covers the country around it.
  await open(page, "Paris", "Paris");
  const parisLayers = page.getByRole("region", { name: "Layers" });
  await expect(parisLayers).toContainText("Kingdom of France");
  await expect(parisLayers.locator(".inherited").first()).toContainText("from France");

  // The country is no longer a place: it lists the places it covers.
  await parisLayers.getByRole("link", { name: "Kingdom of France" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Kingdom of France" })).toBeVisible();
  const territory = page.getByRole("region", { name: "Territory" });
  await expect(territory.getByRole("link", { name: "France", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Location" })).toHaveCount(0);
});

test("territory: add a coverage on a new part, then make that part a place", async ({ page }) => {
  await openEarth(page, "Earth coverage form");
  await setDate(page, "1600");
  await open(page, "Paris", "Paris");
  const layers = page.getByRole("region", { name: "Layers" });
  await layers.getByRole("button", { name: "Add a coverage" }).click();
  await page.getByLabel("Layer", { exact: true }).selectOption("religion");
  await page.getByRole("combobox", { name: "Holder" }).fill("Protestant");
  await page
    .getByRole("option", { name: /^Protestantism/ })
    .first()
    .click();
  await page.getByLabel("Strength").selectOption("minor");
  await page.getByLabel("Share in percent").fill("15");
  await page.getByLabel("Part of the place").selectOption("new");
  await page.getByLabel("Name of the new part").fill("Faubourg Saint-Germain");
  await page.getByLabel("When the coverage held").fill("1560..1685");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(layers.getByRole("status")).toContainText("Coverage added.");
  await expect(layers).toContainText("Religion");
  await expect(layers).toContainText("minor, 15%");
  await expect(layers).toContainText("in Faubourg Saint-Germain");

  // Too much: two shares that add up to more than 100% are flagged, not refused.
  await layers.getByRole("button", { name: "Add a coverage" }).click();
  await page.getByLabel("Layer", { exact: true }).selectOption("religion");
  await page.getByRole("combobox", { name: "Holder" }).fill("Catholic");
  await page
    .getByRole("option", { name: /^Catholic/ })
    .first()
    .click();
  await page.getByLabel("Strength").selectOption("dominant");
  await page.getByLabel("Share in percent").fill("95");
  await page.getByLabel("Part of the place").selectOption({ label: "Faubourg Saint-Germain" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(layers.getByTestId("coverage-issue-over-100")).toBeVisible();

  const zone = layers.getByTestId("zone").filter({ hasText: "Faubourg Saint-Germain" });
  await zone.getByRole("button", { name: "Make it a place" }).click();
  await page.getByLabel("Type of the new place").selectOption("district");
  await page.getByRole("button", { name: "Create the place" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Faubourg Saint-Germain" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Location" })).toContainText("Paris");
  await expect(page.getByRole("region", { name: "Layers" })).toContainText("Protestantism");
});
