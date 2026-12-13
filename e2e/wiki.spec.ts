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

  await openAnyDate(page, "Roman Empire", "Roman Empire");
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
  await page.getByRole("button", { name: "Add a relation", exact: true }).click();
  await page.getByLabel("Relation", { exact: true }).selectOption({ label: "serves" });
  await page.getByRole("combobox", { name: "Other entry" }).fill("Augustus");
  await page
    .getByRole("option", { name: /^Augustus/ })
    .first()
    .click();
  await page.getByLabel("Relation time").fill("43 BC..40 BC");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const relations = page.getByTestId("current-relations");
  await expect(relations).toContainText("serves");
  await setDate(page, "35 BC");
  await expect(relations).not.toContainText("serves");
  await page.getByText(/All relations, at any date/).click();
  await expect(page.locator(".all-relations")).toContainText("43 BC – 40 BC");

  // A relation added outside the current date says why it is not shown.
  await page.getByRole("button", { name: "Add a relation", exact: true }).click();
  await page.getByLabel("Relation", { exact: true }).selectOption({ label: "serves" });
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

test("lists, counts and search follow the date; All dates shows everything", async ({ page }) => {
  await openEarth(page, "Earth lists");
  await setDate(page, "1600");
  await page.getByRole("link", { name: /^Character/ }).click();
  const list = page.locator(".entry-list");
  await expect(list).toContainText("Galileo Galilei");
  await expect(list).not.toContainText("Julius Caesar");
  await expect(page.getByTestId("list-count")).toContainText("that exist on 1600");

  // No Roman Empire in 1800, and no Napoleon in 420.
  await setDate(page, "1800");
  const search = page.getByRole("combobox", { name: "Search" });
  await search.fill("Roman Empire");
  await expect(page.locator(".picker-list")).toContainText("at other dates");
  await expect(page.getByRole("option", { name: /^Roman Empire/ })).toHaveCount(0);
  await setDate(page, "420");
  await search.fill("Napoleon");
  await expect(page.locator(".picker-list")).toContainText("at other dates");

  // "All dates" brings everything back, in lists and in search.
  await allDates(page, true);
  await expect(list).toContainText("Charles V");
  await expect(list).toContainText("Julius Caesar");
  await expect(page.getByRole("slider", { name: "Year" })).toBeDisabled();
  await search.fill("Napoleon");
  await page
    .getByRole("option", { name: /^Napoleon/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Napoleon" })).toBeVisible();
  await allDates(page, false);
});

test("the year slider moves the date", async ({ page }) => {
  await openEarth(page, "Earth slider");
  await setDate(page, "1600");
  const slider = page.getByRole("slider", { name: "Year" });
  await slider.fill("1453");
  await expect(page).toHaveURL((url) => url.searchParams.get("at") === "1453");
  await expect(page.getByTestId("cursor-label")).toHaveText("1453");
  await slider.fill("-43");
  await expect(page.getByTestId("cursor-label")).toHaveText("44 BC");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("cursor-label")).toHaveText("43 BC");
});

test("permanent relations outlive the people, lasting ones end with them", async ({ page }) => {
  await openEarth(page, "Earth relations kinds");
  await setDate(page, "1600");
  await openAnyDate(page, "Charles V", "Charles V");
  await expect(page.getByRole("note")).toContainText("Does not exist in 1600");
  const relations = page.getByTestId("current-relations");
  // Still Philip II's father (parentage never ends), but no longer a Habsburg member (lasting).
  const children = page.getByTestId("children");
  await expect(children).toContainText("Philip II of Spain");
  await expect(children.locator(".gone", { hasText: "Philip II of Spain" })).toHaveCount(1);
  await expect(relations).not.toContainText("House of Habsburg");
  await expect(page.getByRole("region", { name: "Took part in" })).toContainText("Battle of Pavia");
  await allDates(page, true);
  await expect(relations).toContainText("House of Habsburg");
  await expect(relations).toContainText(/1500 – .*1558/);
});

test("transitions: a split shows on both sides, and a new absorption can be added", async ({ page }) => {
  await openEarth(page, "Earth transitions");
  await setDate(page, "820");
  await open(page, "Carolingian", "Carolingian Empire");
  await expect(page.getByTestId("fate")).toContainText(
    "Split into West Francia, Middle Francia and East Francia (10 August 843), at Treaty of Verdun.",
  );
  await page.getByTestId("fate").getByRole("link", { name: "West Francia" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "West Francia" })).toBeVisible();
  await expect(page.getByTestId("origin")).toContainText("Formed when Carolingian Empire split");
  await expect(page.getByRole("definition").filter({ hasText: "Kingdom of France" }).first()).toBeVisible();

  // Venice is absorbed by the Habsburg Monarchy, which carries on.
  await setDate(page, "1700");
  await open(page, "Venice", "Republic of Venice");
  const section = page.getByRole("region", { name: "Transitions" });
  await section.getByRole("button", { name: "Add a transition" }).click();
  await page.getByLabel("Kind of transition").selectOption("absorption");
  await expect(page.getByTestId("transition-explain")).toContainText("absorbed by one that already exists");
  await page.getByLabel("Transition date").fill("1797-05-12");
  await page.getByRole("combobox", { name: "Takes over 1", exact: true }).fill("Habsburg");
  await page
    .getByRole("option", { name: /^Habsburg Monarchy/ })
    .first()
    .click();
  await section.getByRole("button", { name: "Add", exact: true }).click();
  await expect(section.getByRole("status")).toContainText("Transition added.");
  await expect(page.getByTestId("fate")).toContainText("Absorbed by Habsburg Monarchy (12 May 1797).");

  await page.getByTestId("fate").getByRole("link", { name: "Habsburg Monarchy" }).click();
  await expect(
    page.getByTestId("transition-gained").filter({ hasText: "Absorbed Republic of Venice" }),
  ).toBeVisible();
});
