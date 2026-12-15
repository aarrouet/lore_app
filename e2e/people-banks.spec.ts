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
  await expect(profile.getByRole("button", { name: "Remove Blood" })).toBeVisible();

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

test("new entries: a person picks a nature and a place a form, and the sidebar lists them", async ({
  page,
}) => {
  await openEarth(page, "Earth natures and forms");
  const sidebar = page.getByRole("navigation", { name: "Entry types" });
  // The old subtypes are gone: Person and Place stand alone, with natures and forms under them.
  await expect(sidebar.getByRole("link", { name: /^Character/ })).toHaveCount(0);
  await expect(sidebar.getByRole("link", { name: /^City/ })).toHaveCount(0);
  await expect(sidebar.getByRole("link", { name: /^Settlement/ })).toBeVisible();

  await page.getByRole("link", { name: "New entry", exact: true }).click();
  const type = page.getByRole("combobox", { name: "Type", exact: true });
  await expect(type.locator("option", { hasText: "Character" })).toHaveCount(0);
  await expect(type.locator("option", { hasText: "Deity" })).toHaveCount(0);
  await type.selectOption("person");
  await page.getByRole("combobox", { name: "Nature", exact: true }).selectOption({ label: "Divine" });
  await page.getByLabel("Title", { exact: true }).fill("The Hearth Mother");
  await page.getByLabel("Since the beginning").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Hearth Mother" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Profile" })).toContainText("Divine");
  await expect(sidebar.getByRole("link", { name: /^Divine/ })).toBeVisible();

  await page.getByRole("link", { name: "New entry", exact: true }).click();
  await type.selectOption("place");
  await page.getByRole("combobox", { name: "Form", exact: true }).selectOption({ label: "Settlement" });
  await page.getByLabel("Title", { exact: true }).fill("Brindle");
  await page.getByLabel("Start").fill("900");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Brindle" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Profile" })).toContainText("Settlement");
});

test("entry fields: only the right kind of entry, burial grounds first, and new ones made on the spot", async ({
  page,
}) => {
  await openEarth(page, "Earth field targets");
  await setDate(page, "1600");
  await open(page, "Galileo", "Galileo Galilei");
  await page.getByRole("link", { name: "Edit" }).click();

  // Place of death offers places only: no dynasty, however it is typed.
  const death = page.getByRole("combobox", { name: "Place of death" });
  await death.fill("Habsburg");
  await expect(page.getByRole("option", { name: /Habsburg/ })).toHaveCount(0);
  await death.fill("Florence");
  await page
    .getByRole("option", { name: /^Florence/ })
    .first()
    .click();
  await expect(death).toHaveValue("Florence");

  // Languages spoken: a language that does not exist yet is made from the field.
  await page
    .locator("legend", { hasText: /^Languages spoken$/ })
    .locator("..")
    .getByRole("button", { name: "Add" })
    .click();
  const lang = page.getByRole("combobox", { name: "Languages spoken" });
  await lang.fill("Tuscan");
  await page.getByRole("option", { name: "+ New language “Tuscan”" }).click();
  await expect(lang).toHaveValue("Tuscan");

  // Burial place: burial grounds only, unless all places are asked for.
  const burial = page.getByRole("combobox", { name: "Burial place" });
  await burial.fill("Florence");
  await expect(page.getByRole("option", { name: /^Florence/ })).toHaveCount(0);
  await page.getByLabel("Show all places").check();
  await burial.fill("Florenc");
  await expect(page.getByRole("option", { name: /^Florence/ }).first()).toBeVisible();

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Galileo Galilei" })).toBeVisible();
  await expect(page.locator(".infobox")).toContainText("Tuscan");
});
