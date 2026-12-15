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

async function open(page: Page, query: string, title: string) {
  await page.getByRole("combobox", { name: "Search" }).fill(query);
  await page
    .getByRole("option", { name: new RegExp(`^${title}`) })
    .first()
    .click();
}

test("people banks: a nature opens its banks, levels are kept, and the list filters by bank", async ({
  page,
}) => {
  await openEarth(page, "Earth people banks");
  await setDate(page, "1630");
  await open(page, "Richelieu", "Cardinal Richelieu");
  await expect(page.getByTestId("profile-line")).toContainText("Clergy, Noble or courtier");
  const profile = page.getByRole("region", { name: "Profile" });
  await expect(profile.getByTestId("slot-nature")).toContainText("Mortal");
  await expect(profile.getByTestId("slot-clergy-rank")).toContainText("Bishop");
  await expect(profile.getByTestId("slot-undead-need")).toHaveCount(0);

  // Undead from 1640: its banks open, and Sunlight is suggested.
  await profile.getByRole("button", { name: "Pick Nature" }).click();
  await page.getByLabel("When, pick").fill("1640..");
  await page.getByRole("button", { name: "Pick Undead" }).click();
  // In 1630 the Undead pick is still to come; it shows from 1640.
  await expect(profile.getByTestId("slot-nature")).toContainText("every date (1)");
  await setDate(page, "1641");
  await expect(profile.getByTestId("slot-nature")).toContainText("Undead");
  await profile.getByRole("button", { name: "Add Sustenance and weaknesses" }).click();
  await page.getByRole("button", { name: "Pick Blood" }).click();
  await expect(profile.getByTestId("slot-undead-need")).toContainText("Blood");

  // A skill with its tier.
  await profile.getByRole("button", { name: "Add Skills" }).click();
  await page.getByLabel("Level").selectOption("Master");
  await page.getByRole("button", { name: "Pick Oratory" }).click();
  await expect(profile.getByTestId("slot-skill")).toContainText("Oratory · Master");

  // Everyone with a vow of celibacy, from the chip.
  await profile.getByTestId("slot-vow").getByRole("link", { name: "Celibacy" }).click();
  await expect(page.getByTestId("held-filter")).toContainText("Celibacy");
  await expect(page.getByRole("link", { name: "Cardinal Richelieu" })).toBeVisible();
});

test("place banks: a city is a Settlement, a port opens its banks, and climate flows down", async ({
  page,
}) => {
  await openEarth(page, "Earth place banks");
  await setDate(page, "1500");
  await open(page, "Venice", "Venice");
  await expect(page.getByTestId("profile-line")).toContainText("Settlement");
  await expect(page.getByTestId("profile-line")).toContainText("Port");
  const profile = page.getByRole("region", { name: "Profile" });
  await expect(profile.getByTestId("slot-port-class")).toContainText("Harbour");
  await expect(profile.getByTestId("slot-goods")).toContainText("Spices");
  await expect(profile.getByTestId("slot-map-tier")).toContainText("Settlement");
  // Florence picks no climate, so it shows Italy's.
  await open(page, "Florence", "Florence");
  await expect(profile.getByTestId("slot-place-climate").getByTestId("inherited")).toContainText(
    "Mediterranean",
  );
});
