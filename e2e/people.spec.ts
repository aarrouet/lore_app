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
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

async function pick(page: Page, label: string, query: string, title: string) {
  await page.getByRole("combobox", { name: label }).fill(query);
  await page
    .getByRole("option", { name: new RegExp(`^${title}`) })
    .first()
    .click();
}

test("a person's page shows family, partners and relationships, and edits them", async ({ page }) => {
  await openEarth(page, "Earth people");
  await setDate(page, "1550");
  await open(page, "Charles V", "Charles V");

  // Old "parent of" relations became parent links: children show on the parent's page.
  const children = page.getByTestId("children");
  await expect(children).toContainText("Philip II of Spain");
  await expect(children).toContainText("illegitimate");

  // Create a new child in one go; siblings follow from the shared parent.
  await page.getByRole("button", { name: "Create a new child" }).click();
  await page.getByLabel("New relative name").fill("Margaret of Parma");
  await page.getByLabel("New relative gender").selectOption("Female");
  await page.getByLabel("New relative birth").fill("1522");
  await page.getByRole("button", { name: "Create the child" }).click();
  await expect(children).toContainText("Margaret of Parma");
  await page.getByRole("link", { name: "Margaret of Parma" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Margaret of Parma" })).toBeVisible();
  await expect(page.getByTestId("parents")).toContainText("Charles V");
  await expect(page.getByTestId("siblings")).toContainText("Philip II of Spain");

  // A relationship with phases: friends, from both sides.
  await page.getByRole("button", { name: "Add a relationship" }).click();
  await pick(page, "Other person", "Philip II", "Philip II of Spain");
  await page.getByRole("button", { name: "Add a phase" }).first().click();
  await page.getByLabel("Informal labels").selectOption(["friend"]);
  await page.getByRole("button", { name: "Save" }).click();
  const bonds = page.getByTestId("bonds");
  await expect(bonds).toContainText("friend");
  await expect(bonds).toContainText("half-sibling");

  // A role: each side gets its own word.
  await page.getByRole("button", { name: "Add a role" }).click();
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "patron of" });
  await pick(page, "Role other person", "Philip II", "Philip II of Spain");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("roles")).toContainText("patron of");
  await page.getByTestId("roles").getByRole("link", { name: "Philip II of Spain" }).click();
  await expect(page.getByTestId("roles")).toContainText("client of");
});

test("an entry can exist since the beginning, or end at an unknown date", async ({ page }) => {
  await openEarth(page, "Earth bounds");
  await page.goto(page.url().replace(/\/w\/([^/?]+).*/, "/w/$1/new?type=deity"));
  await page.getByLabel("Title", { exact: true }).fill("The First Flame");
  await page.getByLabel("Since the beginning").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The First Flame" })).toBeVisible();
  await expect(page.locator(".infobox")).toContainText("since the beginning");
  await expect(page.getByRole("note").first()).toContainText("unusual for a person");

  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Since the beginning").uncheck();
  await page.getByLabel("Start").fill("1200");
  await page.getByLabel("End kind").selectOption("unknown");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".infobox")).toContainText("1200 – ?");
});
