import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import { trackRequests } from "./helpers";

const URL = "/tools/photo-to-scanned-pdf";

/** The corners of the made-up page in every test photo of 1200 x 1500: top left, top right, bottom right, bottom left. */
const CORNERS = [[230, 180], [960, 240], [1060, 1330], [140, 1240]] as const;
/** Squares on the page, in shares of its width and height. `n` of them mark page n. */
const spots = (n: number) => Array.from({ length: n }, (_, i) => [0.15 + i * 0.2, 0.2 + i * 0.15] as const);

/**
 * A photo of a made-up page on a brown table, drawn pixel by pixel through the perspective of its four corners.
 * The right half lies in a shadow. Without a table, nothing stands out.
 */
async function photo(page: Page, n: number, table = true): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const base64 = await page.evaluate(
    ([corners, marks, hasTable]) => {
      const [W, H] = [1200, 1500];
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d")!;
      const image = ctx.createImageData(W, H);
      // Solves the eight numbers that map the photo to the page, by elimination.
      const rows: number[][] = [];
      [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
        const [x, y] = corners[i]!;
        rows.push([x, y, 1, 0, 0, 0, -u! * x, -u! * y, u!], [0, 0, 0, x, y, 1, -v! * x, -v! * y, v!]);
      });
      for (let c = 0; c < 8; c++) {
        const best = rows.slice(c).reduce((m, r, i) => (Math.abs(r[c]!) > Math.abs(rows[m]![c]!) ? c + i : m), c);
        [rows[c], rows[best]] = [rows[best]!, rows[c]!];
        for (let r = 0; r < 8; r++) {
          if (r === c) continue;
          const f = rows[r]![c]! / rows[c]![c]!;
          rows[r] = rows[r]!.map((value, k) => value - f * rows[c]![k]!);
        }
      }
      const m = rows.map((r, i) => r[8]! / r[i]!);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const w = m[6]! * x + m[7]! * y + 1;
          const [u, v] = [(m[0]! * x + m[1]! * y + m[2]!) / w, (m[3]! * x + m[4]! * y + m[5]!) / w];
          let color = hasTable ? [110, 74, 50] : [225, 225, 225];
          if (hasTable && u >= 0 && v >= 0 && u <= 1 && v <= 1) {
            const light = u > 0.5 ? 150 : 225;
            color = marks.some(([a, b]) => Math.abs(u - a!) < 0.04 && Math.abs(v - b!) < 0.028) ? [20, 20, 20] : [light, light, light];
          }
          image.data.set([...color, 255], (y * W + x) * 4);
        }
      }
      ctx.putImageData(image, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1]!;
    },
    [CORNERS.map((c) => [...c] as [number, number]), spots(n).map((s) => [...s]), table] as const,
  );
  return { name: `page-${n}.png`, mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}

async function add(page: Page, files: Awaited<ReturnType<typeof photo>>[]) {
  await page.locator('input[type="file"]').first().setInputFiles(files);
  await expect(page.getByRole("button", { name: /^Edit the corners of page/ })).toHaveCount(files.length, { timeout: 30_000 });
}

const corner = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name} corner of the page`) });
async function position(page: Page, name: string): Promise<[number, number]> {
  const label = (await corner(page, name).getAttribute("aria-label"))!;
  return /, (\d+) pixels across, (\d+) down/.exec(label)!.slice(1).map(Number) as [number, number];
}

/** Moves a corner to a pixel with the keyboard only. */
async function moveTo(page: Page, name: string, x: number, y: number) {
  await corner(page, name).focus();
  for (let i = 0; i < 300; i++) {
    const [px, py] = await position(page, name);
    const [dx, dy] = [x - px, y - py];
    if (dx === 0 && dy === 0) return;
    const away = dx !== 0 ? dx : dy;
    const way = dx !== 0 ? (dx > 0 ? "Right" : "Left") : dy > 0 ? "Down" : "Up";
    await page.keyboard.press(`${Math.abs(away) >= 50 ? "Control+" : Math.abs(away) >= 10 ? "" : "Alt+"}Arrow${way}`);
  }
  throw new Error(`The corner ${name} did not reach ${x}, ${y}.`);
}

async function makePdf(page: Page) {
  await page.getByRole("button", { name: /^Make a PDF of/ }).click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  expect(file.suggestedFilename()).toBe("scan.pdf");
  return PDFDocument.load(await readFile(await file.path()));
}

/** The picture on every page of the PDF. */
function pictures(doc: PDFDocument) {
  return doc.getPages().map((page) => {
    const xObjects = page.node.Resources()!.lookup(PDFName.of("XObject"), PDFDict);
    const stream = doc.context.lookup(xObjects.values()[0]) as PDFRawStream;
    const number = (key: string) => (stream.dict.lookup(PDFName.of(key)) as PDFNumber).asNumber();
    return { width: number("Width"), height: number("Height"), bits: number("BitsPerComponent"), filter: String(stream.dict.get(PDFName.of("Filter"))), bytes: stream.contents, page: page.getSize() };
  });
}

/** Decodes a JPEG in the browser and finds the middle of each dark square, the paper around it, and what is at the edges. */
async function look(page: Page, jpeg: Uint8Array, marks: readonly (readonly [number, number])[]) {
  return page.evaluate(
    async ([base64, expected]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: "image/jpeg" }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      const at = (x: number, y: number) => data[(Math.round(y) * width + Math.round(x)) * 4]!;
      const errors = expected.map(([u, v]) => {
        let [sx, sy, n] = [0, 0, 0];
        for (let y = Math.round((v! - 0.06) * height); y < (v! + 0.06) * height; y++) {
          for (let x = Math.round((u! - 0.08) * width); x < (u! + 0.08) * width; x++) {
            if (at(x, y) >= 100) continue;
            sx += x + 0.5;
            sy += y + 0.5;
            n++;
          }
        }
        return Math.hypot(sx / n - u! * width, sy / n - v! * height);
      });
      const edges = [0.1, 0.5, 0.9].flatMap((t) => [at(t * width, 4), at(t * width, height - 5), at(4, t * height), at(width - 5, t * height)]);
      return { errors, darkestEdge: Math.min(...edges), paper: [at(width * 0.3, height * 0.9), at(width * 0.8, height * 0.9)] };
    },
    [Buffer.from(jpeg).toString("base64"), marks.map((m) => [...m])] as const,
  );
}

test.describe("Photo to Scanned PDF", () => {
  test.setTimeout(90_000);

  test("suggests the corners, straightens the page to within two pixels, and removes the shadow", async ({ page, baseURL }) => {
    const tracker = trackRequests(page);
    await page.goto(URL);
    await add(page, [await photo(page, 4)]);
    await expect(page.getByText("The corners are a suggestion.")).toBeVisible();
    for (const [i, name] of ["Top left", "Top right", "Bottom right", "Bottom left"].entries()) {
      const [x, y] = await position(page, name);
      expect(Math.hypot(x - CORNERS[i]![0], y - CORNERS[i]![1]), name).toBeLessThan(6);
      await moveTo(page, name, CORNERS[i]![0], CORNERS[i]![1]);
    }
    const [scan] = pictures(await makePdf(page));
    expect([Math.round(scan!.page.width), Math.round(scan!.page.height)]).toEqual([595, 842]);
    const seen = await look(page, scan!.bytes, spots(4));
    for (const error of seen.errors) expect(error).toBeLessThan(2);
    expect(seen.darkestEdge).toBeGreaterThan(190); // no strip of the table
    for (const paper of seen.paper) expect(paper).toBeGreaterThan(235); // the half in the shadow too
    expect(tracker.external(baseURL!)).toEqual([]);
    expect(tracker.all.filter((r) => r.method() !== "GET")).toEqual([]);
  });

  test("four photos make one PDF in the chosen order, and it goes on to Searchable PDF", async ({ page }) => {
    await page.goto(URL);
    await add(page, await Promise.all([1, 2, 3, 4].map((n) => photo(page, n))));
    await page.getByRole("button", { name: "Move page 4 up" }).click();
    await page.getByRole("button", { name: "Move page 3 up" }).click(); // now 1, 4, 2, 3
    await page.getByRole("button", { name: "Remove page 1" }).click(); // now 4, 2, 3
    await add2(page, await photo(page, 1)); // now 4, 2, 3, 1
    await page.getByText("Letter", { exact: true }).click();
    const scans = pictures(await makePdf(page));
    expect(scans).toHaveLength(4);
    for (const [i, n] of [4, 2, 3, 1].entries()) {
      expect([scans[i]!.page.width, scans[i]!.page.height]).toEqual([612, 792]);
      const seen = await look(page, scans[i]!.bytes, spots(4));
      expect(seen.errors.filter((e) => Number.isFinite(e)).length, `page ${i + 1}`).toBe(n); // page n has n squares
    }
    await page.getByRole("button", { name: "Make it searchable" }).click();
    await expect(page).toHaveURL(/\/tools\/ocr-pdf/);
    await expect(page.getByText("scan.pdf").first()).toBeVisible();
  });

  test("black and white is one bit for each pixel, and a page can be turned", async ({ page }) => {
    await page.goto(URL);
    await add(page, [await photo(page, 2)]);
    await page.getByText("Black and white", { exact: true }).click();
    await page.getByRole("button", { name: "Turn right" }).click();
    const [scan] = pictures(await makePdf(page));
    expect(scan!.bits).toBe(1);
    expect(scan!.filter).toContain("FlateDecode");
    expect(scan!.page.width).toBeGreaterThan(scan!.page.height);
    expect(scan!.width).toBeGreaterThan(scan!.height);
  });

  test("says when it finds no edges, and never folds the page over", async ({ page }) => {
    await page.goto(URL);
    await add(page, [await photo(page, 1, false)]);
    await expect(page.getByText("No clear edges were found. Drag the four corners onto the page.")).toBeVisible();
    await expect(page.getByText(/Set their corners before you make the PDF/)).toBeVisible();
    const surface = (await page.getByTestId("scan-surface").boundingBox())!;
    const handle = (await corner(page, "Top left").boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(surface.x + surface.width * 0.3, surface.y + surface.height * 0.3, { steps: 4 });
    await expect(page.getByTestId("scan-loupe")).toBeVisible();
    const [x, y] = await position(page, "Top left");
    expect(Math.abs(x - 360) < 8 && Math.abs(y - 450) < 8).toBe(true);
    await page.mouse.move(surface.x + surface.width * 0.95, surface.y + surface.height * 0.95, { steps: 12 });
    await page.mouse.up();
    await expect(page.getByTestId("scan-loupe")).toHaveCount(0);
    const [fx, fy] = await position(page, "Top left");
    expect(fx < 1080 && fy < 1350).toBe(true); // stopped before the opposite corner
    await expect(page.getByText(/Set their corners before/)).toHaveCount(0);
  });

  test("refuses a broken file, and works by touch on a small screen", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto(URL);
    await page.locator('input[type="file"]').first().setInputFiles({ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
    await expect(page.getByText(/^broken\.jpg: /)).toBeVisible();
    await add(page, [await photo(page, 3)]);
    const before = await position(page, "Bottom left");
    await corner(page, "Bottom left").scrollIntoViewIfNeeded();
    const box = (await corner(page, "Bottom left").boundingBox())!;
    const client = await context.newCDPSession(page);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const d of [8, 16, 24]) await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + d, y: y - d }] });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const after = await position(page, "Bottom left");
    expect(after[0] - before[0]).toBeGreaterThan(50);
    expect(before[1] - after[1]).toBeGreaterThan(50);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await context.close();
  });
});

/** Adds one more photo to a list of three. */
async function add2(page: Page, file: Awaited<ReturnType<typeof photo>>) {
  await page.locator('input[type="file"]').first().setInputFiles([file]);
  await expect(page.getByRole("button", { name: /^Edit the corners of page/ })).toHaveCount(4, { timeout: 30_000 });
}
