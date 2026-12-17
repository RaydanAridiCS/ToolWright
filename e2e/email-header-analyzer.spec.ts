import { expect, test } from "@playwright/test";
import { expectKeptPrivate, trackRequests } from "./helpers";

const PATH = "/tools/email-header-analyzer";
const BOX = "Email headers";

const MAIL = `Received: from vps1.zanzibar.example (vps1.zanzibar.example [203.0.113.99])
\tby mx.inbox.example (Postfix) with ESMTP id 9; Fri, 4 Dec 2026 09:00:00 +0000
Authentication-Results: mx.inbox.example; spf=pass smtp.mailfrom=zanzibar.example; dkim=none; dmarc=fail header.from=bank.example
Received: from mail.bank.example (mail.bank.example [192.0.2.10])
\tby mx.inbox.example (Postfix) with ESMTPS id 8; Fri, 4 Dec 2026 14:00:00 +0000
From: =?UTF-8?Q?B=C3=A4nk?= <service@bank.example>
Reply-To: <x@zanzibar.example>
Subject: <img src=x onerror="document.title='run'">
Date: Fri, 4 Dec 2026 08:59:00 +0000

<b>The zanzibar body</b>`;

test.describe("Email Header Analyzer", () => {
  test("separates reliable lines from claims and keeps the headers private", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(PATH);
    const title = await page.title();
    await page.getByLabel(BOX, { exact: true }).fill(MAIL);

    await expect(page.getByTestId("handover")).toHaveText("vps1.zanzibar.example");
    await expect(page.getByRole("list", { name: "Steps that can be forged" }).getByRole("listitem")).toHaveCount(1);
    const own = page.getByRole("list", { name: "Steps of the receiving side" });
    await expect(own.getByRole("listitem")).toHaveCount(1);
    await expect(own).toContainText("This is 5 h earlier than the step before.");

    const checks = page.getByRole("list", { name: "Recorded results" });
    await expect(checks).toContainText("zanzibar.example allows the server that delivered this mail to send for it.");
    await expect(checks).toContainText("Neither SPF nor DKIM passed for the domain in the From line, bank.example.");
    await expect(page.getByText("This page does not look anything up and does not verify the signature itself.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Addresses" })).toContainText("An answer goes to zanzibar.example, not to bank.example.");
    await expect(page.getByText("Bänk <service@bank.example>").first()).toBeVisible();

    await expectKeptPrivate(page, ["zanzibar", "Zanzibar"], title);
    expect(tracker.external(baseURL!).map((r) => r.url())).toEqual([]);
    expect(tracker.containing("zanzibar")).toEqual([]);
  });

  test("opens an .eml file without its body, and refuses a .msg file", async ({ page }) => {
    await page.goto(PATH);
    const input = page.getByLabel("Open a file", { exact: true });
    await input.setInputFiles({ name: "mail.eml", mimeType: "message/rfc822", buffer: Buffer.from(MAIL.replace(/\n/g, "\r\n")) });
    await expect(page.getByTestId("handover")).toHaveText("vps1.zanzibar.example");
    await expect(page.getByLabel(BOX, { exact: true })).not.toHaveValue(/zanzibar body/);
    await expect(page.locator("main")).not.toContainText("zanzibar body");

    await input.setInputFiles({ name: "mail.msg", mimeType: "application/vnd.ms-outlook", buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]) });
    await expect(page.getByText("This is an Outlook .msg file, which this page cannot read.")).toBeVisible();
  });

  test("repairs a broken paste and explains a text without headers", async ({ page }) => {
    await page.goto(PATH);
    const box = page.getByLabel(BOX, { exact: true });
    await box.fill(MAIL.replace(/\n\t/g, "\n"));
    await expect(page.getByText("2 lines had lost the space at the start and were joined to the header above.")).toBeVisible();
    await expect(page.getByTestId("handover")).toHaveText("vps1.zanzibar.example");
    await box.fill("See you at 5:30, Ann.");
    await expect(page.getByText("No email headers were found in this text.")).toBeVisible();
  });
});
