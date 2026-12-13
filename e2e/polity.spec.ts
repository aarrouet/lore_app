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

test("polities: France shows its king, faiths by edict, vassals and offices", async ({ page }) => {
  await openEarth(page, "Earth polities");
  await setDate(page, "1600");
  await open(page, "Kingdom of France", "Kingdom of France");
  await expect(page.getByTestId("current-reign")).toContainText("Henry IV of France");
  await expect(page.getByTestId("current-reign")).toContainText("King, by inheritance");
  const members = page.getByRole("region", { name: "Members" });
  await expect(members).toContainText("Catholic Church (state faith)");
  await expect(members).toContainText("Protestantism (tolerated)");
  await expect(members).toContainText("First Estate (privileged)");

  // After the Edict of Fontainebleau the Huguenots are banned, and Louis XIV reigns.
  await setDate(page, "1690");
  await expect(members).toContainText("Protestantism (banned)");
  await expect(page.getByTestId("current-reign")).toContainText("Louis XIV");

  // Spain holds Naples and Milan through its subjects.
  await setDate(page, "1590");
  await open(page, "Spain", "Spain");
  const realm = page.getByRole("region", { name: "Realm" });
  await expect(realm.getByTestId("through-subjects")).toContainText("Naples");
  await expect(realm).toContainText("Kingdom of Portugal");
  await expect(realm).toContainText("personal union");

  // A king's page lists what he ruled.
  await page.getByTestId("current-reign").getByRole("link", { name: "Philip II of Spain" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Philip II of Spain" })).toBeVisible();
  await expect(page.getByTestId("ruled").filter({ hasText: "Kingdom of Portugal" })).toBeVisible();
});

test("polities: add a reign with co-rulers, a member and a vassal", async ({ page }) => {
  await openEarth(page, "Earth polity forms");
  await setDate(page, "1600");
  await open(page, "Duchy of Milan", "Duchy of Milan");
  const rulership = page.getByRole("region", { name: "Rulership" });
  await rulership.getByRole("button", { name: "Add a reign" }).click();
  await page.getByRole("combobox", { name: "Ruler 1" }).fill("Philip II of Spain");
  await page
    .getByRole("option", { name: /^Philip II of Spain/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Add a co-ruler" }).click();
  await page.getByRole("combobox", { name: "Ruler 2" }).fill("Charles V");
  await page
    .getByRole("option", { name: /^Charles V/ })
    .first()
    .click();
  await page.getByLabel("Ruler's title").fill("Duke");
  await page.getByLabel("How they came to power").selectOption("inheritance");
  await page.getByLabel("When, reign").fill("1554..1556");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(rulership.getByRole("status")).toContainText("Reign added.");
  await setDate(page, "1555");
  await expect(page.getByTestId("current-reign")).toContainText("Philip II of Spain and Charles V");

  const members = page.getByRole("region", { name: "Members" });
  await members.getByRole("button", { name: "Add a member" }).click();
  await page.getByRole("combobox", { name: "Member" }).fill("Catholic");
  await page
    .getByRole("option", { name: /^Catholic Church/ })
    .first()
    .click();
  await page.getByLabel("Standing").fill("state faith");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(members).toContainText("Catholic Church (state faith)");
  // The Catholic Church covers none of Milan's places in this world: a warning, not a refusal.
  await expect(page.getByTestId("polity-issue-not-on-territory")).toBeVisible();

  const realm = page.getByRole("region", { name: "Realm" });
  await realm.getByRole("button", { name: "Add an overlord or a subject" }).click();
  await page.getByRole("combobox", { name: "Other polity" }).fill("Republic of Venice");
  await page
    .getByRole("option", { name: /^Republic of Venice/ })
    .first()
    .click();
  await page.getByLabel("Kind of link").selectOption("tributary");
  await page.getByLabel("Obligation").selectOption("low");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(realm.getByTestId("subject-link").filter({ hasText: "Republic of Venice" })).toContainText(
    "tributary, low obligation",
  );
});
