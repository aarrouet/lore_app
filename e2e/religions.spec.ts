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
  const search = page.getByRole("combobox", { name: "Search" });
  await search.fill(query);
  await page
    .getByRole("option", { name: new RegExp(`^${title}`) })
    .first()
    .click();
}

test("religions: faiths inherit from their religion, branch off and split", async ({ page }) => {
  await openEarth(page, "Earth faiths");
  await setDate(page, "1600");

  // Calvinism sets its own organisation and inherits the Christian virtues.
  await open(page, "Calvinism", "Calvinism");
  const beliefs = page.getByRole("region", { name: "Beliefs" });
  await expect(beliefs.getByTestId("slot-faith-organisation")).toContainText("Elders and synods");
  await expect(beliefs.getByTestId("slot-virtue").getByTestId("inherited").first()).toContainText(
    "from Christianity",
  );

  // Christianity lists its branches.
  await open(page, "Christianity", "Christianity");
  const branches = page.getByRole("region", { name: "Branches and faiths" });
  await expect(branches.getByRole("link", { name: "Catholic Church" })).toBeVisible();
  await expect(branches.getByRole("link", { name: "Eastern Orthodoxy" })).toBeVisible();

  // The Catholic Church began in a split and gave rise to breakaways.
  await open(page, "Catholic Church", "Catholic Church");
  const transitions = page.getByRole("region", { name: "Transitions" });
  await expect(transitions.getByTestId("transition-origin")).toContainText(
    "Formed when Chalcedonian Church split",
  );
  await expect(transitions.getByText(/Gave rise to Protestantism, which broke away/)).toBeVisible();
});
