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

test("write the Roman Empire page, link Julius Caesar, and see the ruler change with the year", async ({
  page,
}) => {
  await openEarth(page, "Earth wiki");
  await setDate(page, "320");
  await expect(page.getByTestId("cursor-label")).toHaveText("320");
  await open(page, "Roman Empire", "Roman Empire");
  await expect(page.getByRole("heading", { level: 1, name: "Roman Empire" })).toBeVisible();

  const relations = page.getByTestId("current-relations");
  await expect(relations).toContainText("Constantine the Great");
  await expect(page.getByTestId("field-capital")).toContainText("Rome");

  // Write a paragraph that links Julius Caesar with @.
  await page.getByRole("link", { name: "Edit" }).click();
  const body = page.locator(".editor .tiptap");
  await body.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("The empire grew out of the wars of @Julius");
  await page.getByRole("option", { name: /^Julius Caesar/ }).click();
  await page.keyboard.type("and his heir.");
  await page.getByRole("button", { name: "Save" }).click();

  const paragraph = page.locator(".body p", { hasText: "The empire grew out of" });
  const link = paragraph.locator("a.mention", { hasText: "Julius Caesar" });
  await expect(link).toBeVisible();
  await expect(paragraph).toHaveText("The empire grew out of the wars of Julius Caesar and his heir.");

  // The ruler and the capital follow the date.
  await setDate(page, "331");
  await expect(page.getByTestId("field-capital")).toContainText("Constantinople");
  await setDate(page, "1");
  await expect(relations).toContainText("Augustus");
  await expect(relations).not.toContainText("Constantine the Great");
  await setDate(page, "200");
  await expect(relations).not.toContainText("Augustus");

  // The link leads to Caesar, whose page lists the Roman Empire as mentioning him.
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: "Julius Caesar" })).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Mentioned in" })
      .or(page.locator("section", { hasText: "Mentioned in" })),
  ).toContainText("Roman Empire");
});

test("names, existence and breadcrumbs follow the date", async ({ page }) => {
  await openEarth(page, "Earth names");
  await setDate(page, "300");
  await open(page, "Constantinople", "Constantinople");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Byzantium");
  await setDate(page, "1500");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Constantinople");
  await expect(page.getByRole("navigation", { name: "Location" })).toContainText("Earth");

  await open(page, "Roman Empire", "Roman Empire");
  await expect(page.getByRole("note")).toContainText("Does not exist in 1500");

  await setDate(page, "julian:1453-05-29");
  await expect(page.getByTestId("cursor-label")).toHaveText("29 May 1453");
  await setDate(page, "not a date");
  await expect(page.getByTestId("cursor-label")).toHaveClass(/error/);
});

test("a mention can create a draft, and history restores an older version", async ({ page }) => {
  await openEarth(page, "Earth drafts");
  await setDate(page, "1600");
  await open(page, "Galileo", "Galileo Galilei");
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Summary").fill("Changed summary.");
  const body = page.locator(".editor .tiptap");
  await body.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("He corresponded with @Zorbulon Fictus");
  await page.getByRole("option", { name: /Create draft “Zorbulon Fictus”/ }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".summary")).toHaveText("Changed summary.");

  await page.locator(".body a.mention", { hasText: "Zorbulon Fictus" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Zorbulon Fictus" })).toBeVisible();
  await expect(page.locator(".status.draft")).toBeVisible();

  await page.goBack();
  await page.getByRole("link", { name: "History" }).click();
  await page.getByRole("button", { name: "Version 1", exact: true }).click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(page.getByRole("status")).toContainText("Restored version 1");
  await page.getByRole("link", { name: "galileo" }).click();
  await expect(page.locator(".summary")).not.toHaveText("Changed summary.");
});

test("a dated relation added on a page only shows in its years", async ({ page }) => {
  await openEarth(page, "Earth relations");
  await setDate(page, "42 BC");
  await open(page, "Mark Antony", "Mark Antony");
  await page.getByRole("button", { name: "Add a relation" }).click();
  await page.getByLabel("Relation", { exact: true }).selectOption({ label: "friend of" });
  await page.getByRole("combobox", { name: "Other entry" }).fill("Augustus");
  await page
    .getByRole("option", { name: /^Augustus/ })
    .first()
    .click();
  await page.getByLabel("Relation time").fill("43 BC..40 BC");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const relations = page.getByTestId("current-relations");
  await expect(relations).toContainText("friend of");
  await setDate(page, "35 BC");
  await expect(relations).not.toContainText("friend of");
  await page.getByText(/All relations, at any date/).click();
  await expect(page.locator(".all-relations")).toContainText("43 BC – 40 BC");

  // A relation added outside the current date says why it is not shown.
  await page.getByRole("button", { name: "Add a relation" }).click();
  await page.getByLabel("Relation", { exact: true }).selectOption({ label: "enemy of" });
  await page.getByRole("combobox", { name: "Other entry" }).fill("Pompey");
  await page
    .getByRole("option", { name: /^Pompey/ })
    .first()
    .click();
  await page.getByLabel("Relation time").fill("49 BC..48 BC");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("does not show on 35 BC");
  await expect(relations).not.toContainText("Pompey");
});

test("lists, counts and relations follow the date", async ({ page }) => {
  await openEarth(page, "Earth lists");
  await setDate(page, "1600");
  await page.getByRole("link", { name: /^Character/ }).click();
  const list = page.locator(".entry-list");
  await expect(list).toContainText("Galileo Galilei");
  await expect(list).not.toContainText("Julius Caesar");
  const onlyExisting = page.getByLabel(/only those that exist on 1600/);
  await onlyExisting.click();
  await expect(onlyExisting).not.toBeChecked();
  await expect(list).toContainText("Charles V");

  // Charles V died in 1558: in 1600 nothing holds, but his whole story is one click away.
  await open(page, "Charles V", "Charles V");
  await expect(page.getByRole("note")).toContainText("Does not exist in 1600");
  await expect(page.getByRole("region", { name: "Relations" })).toContainText(
    "this entry does not exist then",
  );
  await expect(page.getByRole("region", { name: "Took part in" })).toContainText("Battle of Pavia");
  await setDate(page, "1540");
  await expect(page.getByTestId("current-relations")).toContainText("Philip II of Spain");
  await expect(page.getByTestId("current-relations")).toContainText(/1527 – .*1558/);
});
