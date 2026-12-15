import { type Page, expect, test } from "@playwright/test";

async function openEarth(page: Page, name: string) {
  await page.goto("/");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Start from").selectOption("earth");
  await page.getByRole("button", { name: "Create world" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test("lists: religions sit under the Faith kind, places nest by parent, and linked entries open by type", async ({
  page,
}) => {
  await openEarth(page, "Earth lists");
  const box = page.getByLabel("Date", { exact: true });
  await box.fill("1600");
  await box.press("Enter");
  await expect(page).toHaveURL((url) => url.searchParams.get("at") === "1600");
  // Open a branch by its "· n inside" note, not its link.
  const expand = (name: RegExp) =>
    page
      .getByTestId("entry-tree")
      .locator("summary", { hasText: name })
      .first()
      .locator("small")
      .last()
      .click();
  const sidebar = page.getByRole("navigation", { name: "Entry types" });
  // One faith category: religions are listed inside Group, under its Faith kind.
  const groups = sidebar.locator(".sidebar-type", { has: page.getByRole("link", { name: /^Group \d/ }) });
  await expect(groups.getByRole("link", { name: /^Faith \d/ }).first()).toBeVisible();
  await expect(groups.getByRole("link", { name: /^Religion \d/ })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: /^Religion \d/ })).toHaveCount(1);

  // Places nest: Earth, then Europe, then France, then Paris.
  await sidebar.getByRole("link", { name: /^Place \d/ }).click();
  const tree = page.getByTestId("entry-tree");
  await expect(tree.getByRole("link", { name: "Paris", exact: true })).toBeHidden();
  await expand(/^Earth/);
  await expand(/^Europe/);
  await expand(/^France/);
  await expect(tree.getByRole("link", { name: "Paris", exact: true })).toBeVisible();

  // Linked entries, sorted by type.
  await page.getByLabel("Show linked entries").click();
  await expect(page.getByLabel("Show linked entries")).toBeChecked();
  // The choice holds on the next list.
  await page.getByRole("link", { name: /^Religion \d/ }).click();
  await expand(/^Abrahamic/);
  await expand(/^Christianity/);
  await expand(/^Catholic Church/);
  await page.getByTestId("linked-catholicism").locator("summary").first().click();
  const linked = page.getByTestId("linked-catholicism");
  await linked.locator("summary", { hasText: /^Person/ }).click();
  await expect(linked).toContainText("Cardinal Richelieu");
  await expect(linked.locator("summary", { hasText: /^Place/ })).toBeVisible();
});
