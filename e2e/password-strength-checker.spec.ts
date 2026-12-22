import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const field = (page: Page) => page.getByRole("textbox", { name: "Password to check" });
const parts = (page: Page) => page.getByRole("list", { name: "What guessing programs see" });

/** Opens the page and waits until the word lists are there. */
async function open(page: Page) {
  await page.goto("/tools/password-strength-checker");
  await field(page).click();
  await field(page).fill("x");
  await expect(page.getByTestId("password-band")).toBeVisible();
  await field(page).fill("");
  await page.waitForLoadState("networkidle");
}

test.describe("Password Strength Checker", () => {
  test("makes no request while typing, and keeps the password out of the address, the title and storage", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await open(page);
    const before = tracker.all.length;
    const secret = "Zebra!Canary-7391";
    await field(page).pressSequentially(secret, { delay: 15 });
    await expect(parts(page).getByRole("listitem").first()).toBeVisible();
    await page.getByRole("button", { name: "Show Password to check" }).click();
    await expect(parts(page)).toContainText("Zebra");
    await page.waitForTimeout(700);
    expect(tracker.all.slice(before).map((r) => r.url())).toEqual([]);
    expect(tracker.external(baseURL!)).toEqual([]);
    for (const piece of [secret, "Zebra", "7391"]) {
      expect(tracker.containing(piece)).toEqual([]);
      expect(page.url()).not.toContain(piece);
      expect(await page.title()).not.toContain(piece);
      expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]))).not.toContain(piece);
    }
    await page.reload();
    await expect(field(page)).toHaveValue("");
  });

  test("names the weak parts, and prints them only while the password is visible", async ({ page }) => {
    await open(page);
    await expect(field(page)).toHaveAttribute("type", "password");
    await field(page).fill("P@ssw0rd1987");
    await expect(page.getByTestId("password-band")).toHaveText("Very weak");
    await expect(parts(page).getByRole("listitem")).toHaveCount(2);
    await expect(parts(page)).toContainText("Characters 1 to 8");
    await expect(parts(page)).toContainText("One of the 100 most used passwords, with letters swapped");
    await expect(parts(page)).toContainText("A year.");
    const text = () => page.locator("main").innerText();
    expect(await text()).not.toContain("P@ssw0rd");
    expect(await text()).not.toContain("1987");
    await page.getByRole("button", { name: "Show Password to check" }).click();
    await expect(field(page)).toHaveAttribute("type", "text");
    await expect(parts(page)).toContainText('P@ssw0rd');
    await expect(parts(page)).toContainText('It is "password".');
    await page.getByRole("button", { name: "Show Password to check" }).click();
    expect(await text()).not.toContain("P@ssw0rd");
  });

  test("gives a range with its assumption, and says what it cannot know", async ({ page }) => {
    await open(page);
    await field(page).fill("k7#Qz!m2Vx9$Lp4w");
    await expect(page.getByTestId("password-band")).toHaveText("Strong");
    await expect(page.getByTestId("time-fast-hash")).toHaveText("Days to months");
    await expect(page.getByTestId("time-website")).toHaveText("Centuries or longer");
    await expect(page.getByText("10 billion tries a second", { exact: false })).toBeVisible();
    await expect(page.getByText("A strong result does not mean that the password has not leaked.")).toBeVisible();
    await page.getByRole("link", { name: "Make a random password or passphrase" }).click();
    await expect(page).toHaveURL(/\/tools\/password-generator$/);
  });

  for (const theme of ["light", "dark"]) {
    test(`the result has no accessibility problems (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("tw-theme", t), theme);
      await open(page);
      await field(page).fill("P@ssw0rd-michael1987");
      await expect(page.getByTestId("password-band")).toHaveText("Weak");
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    });
  }

  test("works without a connection once the lists are there", async ({ page, context }) => {
    await open(page);
    await context.setOffline(true);
    await field(page).fill("monkey123");
    await expect(page.getByTestId("password-band")).toHaveText("Very weak");
    await context.setOffline(false);
  });
});
