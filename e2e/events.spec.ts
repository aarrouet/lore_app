import { expect, test } from "@playwright/test";

test("events: kinds in the sidebar, sides and participants, places, and life events", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Name").fill("Earth events");
  await page.getByLabel("Start from").selectOption("earth");
  await page.getByRole("button", { name: "Create world" }).click();
  await expect(page.getByRole("heading", { name: "Earth events" })).toBeVisible();

  const box = page.getByLabel("Date", { exact: true });
  await box.fill("1526");
  await box.press("Enter");
  await expect(page).toHaveURL((url) => url.searchParams.get("at") === "1526");
  // Events are sorted by kind in the sidebar, as groups are.
  const sidebar = page.getByRole("navigation", { name: "Entry types" });
  const events = sidebar.locator(".sidebar-type", { has: page.getByRole("link", { name: /^Event \d/ }) });
  await expect(events.getByRole("link", { name: /^Conflict \d/ })).toBeVisible();

  // The Battle of Pavia: two sides, each with its people. It lasted a day: look at all dates.
  await page.getByLabel("All dates").click();
  await expect(page).toHaveURL((url) => url.searchParams.get("all") === "1");
  await page.getByRole("combobox", { name: "Search" }).fill("Battle of Pavia");
  await page
    .getByRole("option", { name: /^Battle of Pavia/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Battle of Pavia", level: 1 })).toBeVisible();
  const participants = page.getByRole("region", { name: "Participants" });
  const french = participants.getByTestId("event-side").filter({ hasText: "French army" });
  await expect(french).toContainText("lost");
  await expect(french).toContainText("Francis I");
  await expect(french).toContainText("captured");

  // Add a participant on a side.
  await participants.getByRole("button", { name: "+ Add a participant" }).click();
  await participants.getByLabel("Who took part").fill("Henry VIII");
  await page
    .getByRole("option", { name: /^Henry VIII/ })
    .first()
    .click();
  await participants.getByLabel("Role (participant)").fill("ally");
  await participants.getByLabel("Side").selectOption("Imperial and Spanish army");
  await participants.getByRole("button", { name: "Add", exact: true }).click();
  const imperial = participants.getByTestId("event-side").filter({ hasText: "Imperial and Spanish army" });
  await expect(imperial).toContainText("Henry VIII");

  // A theatre, among the other places.
  const places = page.getByRole("region", { name: "Places of the event" });
  await places.getByRole("button", { name: "+ Add a place" }).click();
  await places.getByLabel("Place", { exact: true }).fill("Italy");
  await page
    .getByRole("option", { name: /^Italy/ })
    .first()
    .click();
  await places.getByLabel("Role (place)").fill("theatre");
  await places.getByRole("button", { name: "Add", exact: true }).click();
  await expect(places).toContainText("theatre");

  // Francis I's page lists the battle among his life events.
  await french.getByRole("link", { name: "Francis I" }).click();
  const life = page.getByRole("region", { name: "Took part in" });
  await expect(life).toContainText("Battle of Pavia");
  await expect(life).toContainText("captured");
});
