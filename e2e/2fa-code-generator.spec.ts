import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests } from "./helpers";

const URL_PATH = "/tools/2fa-code-generator";
/** The published key of RFC 6238, "12345678901234567890", in Base32. */
const KEY = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

const field = (page: Page) => page.getByRole("textbox", { name: "Setup key or otpauth:// link" });
const code = (page: Page) => page.getByTestId("otp-code");
/** Sets the clock of the device. It stands still there, so that a slow test does not slip into the next period. */
const setClock = (page: Page, seconds: number) => page.clock.setFixedTime(seconds * 1000);
const openAt = async (page: Page, seconds: number) => {
  await setClock(page, seconds);
  await page.goto(URL_PATH);
};
const everywhere = (page: Page) => page.evaluate(() => [location.href, document.title, JSON.stringify(localStorage), JSON.stringify(sessionStorage), JSON.stringify(history.state), document.cookie].join("\n"));

test("makes the published codes, and the key goes nowhere", async ({ page }) => {
  const requests = trackRequests(page);
  await openAt(page, 1111111109);
  await field(page).fill(KEY.toLowerCase().replace(/(.{4})/g, "$1 "));
  await expect(code(page)).toHaveText("081 804");
  // RFC 6238: 1111111109 is in the last second of its period, and 1111111111 is in the next one.
  await expect(page.getByTestId("otp-next")).toHaveText("050 471");
  await expect(page.getByTestId("otp-left")).toHaveText("1 second left");
  await page.getByRole("combobox", { name: "Digits" }).selectOption("8");
  await expect(code(page)).toHaveText("0708 1804");

  await setClock(page, 1111111111);
  await expect(code(page)).toHaveText("1405 0471");
  await expect(page.getByTestId("otp-left")).toHaveText("29 seconds left");

  for (const place of [await everywhere(page)]) expect(place.toUpperCase()).not.toContain(KEY.slice(0, 8));
  await expect(page).toHaveURL(new RegExp(`${URL_PATH}$`));
  expect(requests.containing(KEY)).toEqual([]);
  expect(requests.external(new URL(page.url()).origin)).toEqual([]);
  await page.reload();
  await expect(field(page)).toHaveValue("");
});

test("reads a link with its settings", async ({ page }) => {
  const key256 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA";
  await openAt(page, 59);
  await field(page).fill(`otpauth://totp/Example:ann%40example.com?secret=${key256}&issuer=Example&algorithm=SHA256&digits=8&period=30`);
  await expect(page.getByRole("combobox", { name: "Algorithm" })).toHaveValue("SHA-256");
  await expect(code(page)).toHaveText("4611 9246");
  await field(page).fill("otpauth://hotp/x?secret=GEZDGNBV&counter=1");
  await expect(page.getByText("This link is for codes that count up with each use.")).toBeVisible();
  await expect(code(page)).toBeHidden();
  await field(page).fill("GEZD 0NBV");
  await expect(page.getByText("Character 5 does not occur in setup keys")).toBeVisible();
});

test("makes a new key, and reads its QR code back from a picture", async ({ page }) => {
  await page.goto(URL_PATH);
  await page.getByRole("button", { name: "New random key" }).click();
  const key = await field(page).inputValue();
  expect(key.replaceAll(" ", "")).toMatch(/^[A-Z2-7]{32}$/);
  await page.getByRole("textbox", { name: "Service" }).fill("My Shop");
  const picture = await page.getByRole("img", { name: "QR code with the setup key" }).screenshot();

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(code(page)).toBeHidden();
  await page.locator('input[type="file"]').setInputFiles({ name: "qr.png", mimeType: "image/png", buffer: picture });
  await expect(field(page)).toHaveValue(key);
  await expect(code(page)).toHaveText(/^\d{3} \d{3}$/);
  await page.getByText("Show the key as a QR code").click();
  await expect(page.getByRole("textbox", { name: "Service" })).toHaveValue("My Shop");
  expect(await everywhere(page)).not.toContain(key.slice(0, 9));
});

test("checks a code and says how far the clock is off", async ({ page }) => {
  await openAt(page, 1111111111);
  await field(page).fill(KEY);
  const check = async (text: string) => {
    await page.getByRole("textbox", { name: "Code from another device" }).fill(text);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    return page.getByTestId("otp-check");
  };
  await expect(await check("050 471")).toContainText("The code is right");
  // The code of 1111111109 ran out with the end of its period, a second before.
  await expect(await check("081804")).toContainText("It ran out 1 second ago.");
  await expect(await check("123")).toContainText("a code has 6 digits");
  await expect(await check("000000")).toContainText("The code does not fit");

  await setClock(page, 1111111111 + 600);
  await expect(page.getByTestId("otp-left")).toHaveText("29 seconds left");
  // It is valid from 1111111110 to 1111111139, which is 601 to 572 seconds before.
  await expect(await check("050471")).toContainText("is 9 minutes 32 seconds to 10 minutes 1 second behind the clock of this device");
});

test("a picture without a QR code is refused, and the page has no accessibility problem", async ({ page }) => {
  await page.goto(URL_PATH);
  const picture = await page.getByRole("heading", { level: 1 }).screenshot();
  await page.locator('input[type="file"]').setInputFiles({ name: "x.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByText("No QR code was found in this picture.")).toBeVisible();
  await page.getByRole("button", { name: "New random key" }).click();
  await expect(code(page)).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations).toEqual([]);
});
