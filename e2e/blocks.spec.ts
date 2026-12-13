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

async function open(page: Page, query: string, title: string) {
  const search = page.getByRole("combobox", { name: "Search" });
  await search.fill(query);
  await page
    .getByRole("option", { name: new RegExp(`^${title}`) })
    .first()
    .click();
}

test("blocks: laws and doctrines follow the date, and two faiths compare slot by slot", async ({ page }) => {
  await openEarth(page, "Earth blocks");
  await setDate(page, "1650");
  await open(page, "Kingdom of France", "Kingdom of France");
  const laws = page.getByRole("region", { name: "Laws" });
  await expect(laws.getByTestId("slot-authority")).toContainText("Limited");
  await expect(laws.getByTestId("slot-succession-gender")).toContainText("Male only");
  await setDate(page, "1700");
  await expect(laws.getByTestId("slot-authority")).toContainText("Absolute");

  await open(page, "Catholic Church", "Catholic Church");
  const beliefs = page.getByRole("region", { name: "Beliefs" });
  await expect(beliefs.getByTestId("slot-clergy")).toContainText("Celibate clergy");
  await beliefs.getByRole("button", { name: "Compare with…" }).click();
  await page.getByRole("combobox", { name: "Compare with" }).fill("Calvinism");
  await page
    .getByRole("option", { name: /^Calvinism/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Catholic Church and Calvinism");
  await expect(page.getByTestId("compare-clergy")).toContainText("Married clergy");
  await expect(page.getByTestId("compare-clergy")).toHaveClass(/differs/);
  await expect(page.getByTestId("compare-theism")).toHaveClass(/same/);
});

test("blocks: write a block, pick it, and see an unmet requirement", async ({ page }) => {
  await openEarth(page, "Earth library");
  await setDate(page, "1600");
  await page.getByRole("link", { name: "Block library" }).click();
  await page.getByRole("button", { name: "Write your own block" }).click();
  await page.getByLabel("Block name").fill("Star readers");
  await page.getByLabel("Block slot").selectOption("tradition");
  await page.getByLabel("Meaning", { exact: true }).fill("They read omens in the stars.");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Star readers added to the library.");

  await open(page, "French", "French");
  const culture = page.getByRole("region", { name: "Culture" });
  await expect(culture.getByTestId("slot-ethos")).toContainText("Courtly");
  await culture.getByRole("button", { name: "Pick Traditions" }).click();
  await page.getByLabel("Search blocks").fill("star");
  await page.getByRole("button", { name: "Pick Star readers" }).click();
  await expect(culture.getByTestId("slot-tradition")).toContainText("Star readers");

  // Seafarers needs the sea: picked anyway, with a warning.
  await culture.getByRole("button", { name: "Pick Traditions" }).click();
  await page.getByLabel("Search blocks").fill("seafarers");
  await page.getByRole("button", { name: "Pick Seafarers" }).click();
  await expect(culture.getByTestId("slot-tradition")).toContainText("needs: Covers an island or a sea");
  await expect(culture.getByTestId("block-issue-requirement-unmet")).toBeVisible();
});
