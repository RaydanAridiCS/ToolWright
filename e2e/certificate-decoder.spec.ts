import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { X509Certificate } from "node:crypto";
import { certificate, keys, pem, privateDer, privatePem, request } from "../packages/core/tests/make-certificate";
import { trackRequests } from "./helpers";

const URL_PATH = "/tools/certificate-decoder";
const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 19);
const ROOT = { subject: { CN: "Test Root" }, key: keys("RSA", "root") };
const MIDDLE = { subject: { CN: "Test Middle" }, key: keys("P-384", "middle") };
const SERVER = { subject: { CN: "shop.example.com" }, key: keys("Ed25519", "server"), names: ["shop.example.com", "*.shop.example.com"], usage: [0] };
const root = certificate({ ...ROOT, ca: true, to: "2051-01-01T00:00:00" });
const middle = certificate({ ...MIDDLE, issuer: ROOT, ca: 0, to: "2040-01-01T00:00:00" });
const server = certificate({ ...SERVER, issuer: MIDDLE, ca: false, from: day(-10), to: day(30.5) });

const box = (page: Page) => page.getByRole("textbox", { name: "Certificates as text" });
const links = (page: Page) => page.getByTestId("chains").getByRole("listitem");

test("shows names, days left, key and fingerprint, and puts a chain in order", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const requests = trackRequests(page);
  await page.goto(URL_PATH);
  await box(page).fill(`${pem(root)}${pem(server)}${pem(middle)}`);
  await expect(links(page)).toHaveCount(3);
  await expect(links(page).nth(0)).toContainText("shop.example.com");
  await expect(links(page).nth(0)).toContainText("30 days left");
  await expect(links(page).nth(0)).toContainText("Signed by Test Middle. The signature fits.");
  await expect(links(page).nth(1)).toContainText("Signed by Test Root. The signature fits.");
  await expect(links(page).nth(2)).toContainText("Signed by itself");

  const details = page.getByTestId("certificate").nth(1);
  await expect(details).toContainText("*.shop.example.com");
  await expect(details).toContainText("Ed25519, 256 bits");
  await expect(details).toContainText(new X509Certificate(server).fingerprint256);
  await expect(page.getByTestId("certificate").nth(0)).toContainText("RSA, 2,048 bits, Exponent 65537");

  await page.getByRole("button", { name: "Copy in this order" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replaceAll("\r\n", "\n")).toBe(`${pem(server)}${pem(middle)}${pem(root)}`);
  await expect(page).toHaveURL(new RegExp(`${URL_PATH}$`));
  expect(requests.external(new URL(page.url()).origin)).toEqual([]);
  expect(requests.containing("shop.example.com")).toEqual([]);
});

test("says which link is missing, does not fit or has expired", async ({ page }) => {
  await page.goto(URL_PATH);
  await box(page).fill(pem(server));
  await expect(links(page)).toHaveCount(1);
  await expect(links(page)).toContainText("Its issuer, Test Middle, is not in the list.");

  const impostor = certificate({ ...MIDDLE, key: keys("P-384", "other"), issuer: ROOT, ca: 0 });
  await box(page).fill(`${pem(server)}${pem(impostor)}`);
  await expect(links(page).first()).toContainText("the signature was made with another key");

  await box(page).fill(pem(certificate({ ...SERVER, issuer: MIDDLE, from: day(-90), to: day(-3.5) })));
  await expect(links(page)).toHaveCount(1);
  await expect(links(page)).toContainText("Expired 3 days ago");
  await expect(page.getByTestId("certificate")).toContainText("(expired 3 days ago)");
});

test("compares the key of a certificate with the key of a request", async ({ page }) => {
  await page.goto(URL_PATH);
  await page.locator('input[type="file"]').setInputFiles([
    { name: "server.der", mimeType: "application/pkix-cert", buffer: Buffer.from(server) },
    { name: "server.csr", mimeType: "application/pkcs10", buffer: Buffer.from(pem(request(SERVER), "CERTIFICATE REQUEST")) },
  ]);
  await expect(page.getByTestId("same-key")).toContainText("have the same public key");
  await expect(page.getByTestId("certificate").nth(1)).toContainText("It was made with the key of this request.");
  await box(page).fill(`${pem(middle)}${pem(request(SERVER), "CERTIFICATE REQUEST")}`);
  await expect(page.getByTestId("same-key")).toContainText("have different public keys");
});

test("takes a private key off the page and does not read it", async ({ page }) => {
  await page.goto(URL_PATH);
  const secret = privatePem(SERVER.key);
  const inside = secret.split("\n")[1] as string;
  const everything = () => page.evaluate(() => [document.documentElement.outerHTML, location.href, document.title, ...Array.from(document.querySelectorAll("input, textarea"), (field) => (field as HTMLInputElement).value), JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join("\n"));

  await box(page).fill(`${secret}${pem(server)}`);
  await expect(page.getByText("There was a private key in it")).toBeVisible();
  await expect(links(page)).toHaveCount(1);
  expect(await everything()).not.toContain(inside);

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByText("There was a private key in it")).toBeHidden();
  // The same key as a file, and as Base64 without the lines that name it.
  await page.locator('input[type="file"]').setInputFiles({ name: "server.der", mimeType: "application/octet-stream", buffer: Buffer.from(privateDer(SERVER.key)) });
  await expect(page.getByText("There was a private key in it")).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await box(page).fill(inside);
  await expect(page.getByText("There was a private key in it")).toBeVisible();
  await expect(box(page)).toHaveValue("");
  expect(await everything()).not.toContain(inside);
});

test("says what is wrong with a damaged file", async ({ page }) => {
  await page.goto(URL_PATH);
  await box(page).fill(`${pem(server.slice(0, 200))}${pem(root)}`);
  await expect(page.getByText("1 part could not be read")).toBeVisible();
  await expect(page.getByText(/^Part 1: It is damaged/)).toBeVisible();
  await expect(page.getByTestId("certificate")).toHaveCount(1);
  await page.locator('input[type="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello, world") });
  await expect(page.getByText("notes.txt: This is not a certificate or a signing request.")).toBeVisible();
});

test("the sample works, and the page has no accessibility problem", async ({ page }) => {
  await page.goto(URL_PATH);
  await page.getByRole("button", { name: "Sample" }).click();
  await expect(links(page)).toHaveCount(2);
  await expect(page.getByText("They came in another order.")).toBeVisible();
  await expect(page.getByTestId("same-key").getByRole("listitem")).toHaveText(["The request for shop.example.com and the certificate for shop.example.com have the same public key."]);
  // The number of days has a comma in it until 2033.
  await expect(page.getByTestId("certificate").first()).toContainText(/\(([\d,]+ days?|less than one day) left\)/);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations).toEqual([]);
});
