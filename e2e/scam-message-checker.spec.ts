import { expect, test } from "@playwright/test";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/scam-message-checker";
const BOX = "Message to check";

test.describe("Scam Message Checker", () => {
  test("explains each sign, checks the link and keeps the message private", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await page.getByLabel(BOX, { exact: true }).fill("Zanzibar Bank: your account is locked. Send us the code we texted you within 2 hours: https://paypal.com.zanzibar.example/a");

    const signs = page.getByRole("list", { name: "Signs found" });
    await expect(signs.getByRole("listitem")).toHaveCount(4);
    await expect(signs).toContainText("It threatens you with a loss");
    await expect(signs).toContainText("It asks for a code, a password or card details");
    await expect(signs).toContainText("It puts you under time pressure");
    await expect(signs).toContainText("The link goes to zanzibar.example");
    await expect(page.getByText("Sign 1 of 4: It threatens you with a loss")).toBeVisible();
    await expect(page.getByTestId("link-domain")).toHaveText("zanzibar.example");
    await expect(page.locator('a[href*="zanzibar"]')).toHaveCount(0);
    await expect(page.getByText("Call your bank now, with the number on your card.")).toBeVisible();

    await expectKeptPrivate(page, ["zanzibar", "Zanzibar"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    expect(tracker.containing("zanzibar")).toEqual([]);
  });

  test("gives no score and no all-clear", async ({ page }) => {
    await page.goto(PATH);
    const box = page.getByLabel(BOX, { exact: true });
    await box.fill("Hi Mum, home by six. Can you put the oven on?");
    await expect(page.getByTestId("no-signs")).toHaveText("None of these signs were found.");
    await expect(page.getByText("If you did not expect this message, check with the sender another way.")).toBeVisible();
    await expect(page.getByText("Do not tap the link")).toBeVisible();
    await page.getByRole("button", { name: "Sample" }).click();
    await expect(page.locator("mark").first()).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/\d\s?%|message is safe|looks safe|risk score|low risk|high risk/i);

    await box.fill("Ihr Paket konnte nicht zugestellt werden, weil die Hausnummer fehlt. Bitte geben Sie Ihre Adresse auf der Seite noch einmal ein.");
    await expect(page.getByText("This does not look like an English message.")).toBeVisible();
  });
});
