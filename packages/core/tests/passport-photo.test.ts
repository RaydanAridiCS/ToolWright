import { describe, expect, it } from "vitest";
import { customSize, formatLength, formatRange, frameForHead, growFrame, insidePhoto, keepRatio, measure, mmToPixels, movePoint, PHOTO_SIZES, SHEET_RULES, sheetLayout, SHEETS, type PhotoSize } from "../src/passport-photo";
import { NO_TURN, turnedSize } from "../src/image-crop";
import { sheetToPdf } from "../src/passport-sheet-pdf";

/** A minimal valid JPEG (gray 2×1) built by hand. */
function makeJpeg(): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
    0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09, 0x09, 0x08,
    0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12, 0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a,
    0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34,
    0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00,
    0x01, 0x00, 0x02, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01,
    0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09,
    0x0a, 0x0b, 0xff, 0xc4, 0x00, 0xb5, 0x10, 0x00, 0x02, 0x01, 0x03, 0x03, 0x02, 0x04, 0x03, 0x05, 0x05, 0x04, 0x04,
    0x00, 0x00, 0x01, 0x7d, 0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61,
    0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33,
    0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36,
    0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
    0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84,
    0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
    0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6,
    0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6,
    0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa, 0xff, 0xda, 0x00, 0x08, 0x01,
    0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9,
  ]);
}

const byId = (id: string) => PHOTO_SIZES.find((s) => s.id === id)!;
const picture = { width: 3000, height: 4000 };

describe("the sizes", () => {
  it("each have an official https source and the day it was read", () => {
    expect(PHOTO_SIZES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(PHOTO_SIZES.map((s) => s.id)).size).toBe(PHOTO_SIZES.length);
    for (const size of PHOTO_SIZES) {
      expect(size.source, size.id).toMatch(/^https:\/\/[^/]*(\.gov|\.gov\.[a-z]{2}|\.gv\.at|\.go\.kr|\.government\.nl|poliziadistato\.it|borger\.dk|\.gov\.cn)\//);
      expect(size.read, size.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(size.head, size.id).toBeDefined();
    }
  });

  it("turn into the known number of pixels", () => {
    expect([mmToPixels(35, 300), mmToPixels(45, 300)]).toEqual([413, 531]);
    expect([mmToPixels(35, 600), mmToPixels(45, 600)]).toEqual([827, 1063]);
    expect(mmToPixels(byId("us").width, 300)).toBe(600);
  });

  it("show millimetres or inches, as their page does", () => {
    expect(formatRange(byId("uk").head as { min: number; max: number })).toBe("29 to 34 mm");
    expect(formatRange(byId("pl").head as { min: number; max: number })).toBe("31.5 to 36 mm");
    expect(formatRange(byId("us").head as { min: number; max: number }, true)).toBe("1 to 1.38 in");
    expect(formatLength(10)).toBe("10 mm");
  });

  it("can be the visitor's own, within limits", () => {
    expect(customSize(35, 45, "mm")).toMatchObject({ width: 35, height: 45 });
    expect(customSize(2, 2, "in")).toMatchObject({ width: 50.8, height: 50.8, inches: true });
    for (const bad of [[NaN, 45], [0, 45], [35, 500], [-35, 45], [Infinity, 1]] as const) expect(customSize(bad[0], bad[1], "mm")).toMatch(/between 10 and 150 mm/);
  });
});

describe("the frame", () => {
  const marks = { top: 1000, eyes: 1500, chin: 2100 };

  it("gives the marked head a height the page asks for, for every size", () => {
    for (const size of PHOTO_SIZES) {
      const frame = frameForHead(size, marks, 1500, picture);
      expect(frame.width / frame.height, size.id).toBeCloseTo(size.width / size.height, 2);
      expect(frame.x + frame.width / 2).toBeCloseTo(1500, -1);
      const [head, ...others] = measure(size, marks, frame);
      expect(head!.ok, size.id).not.toBe(false);
      if (size.id !== "us") for (const other of others) expect(other.ok, `${size.id}: ${other.label}`).toBe(true);
    }
    expect(measure(byId("at"), marks, frameForHead(byId("at"), marks, 1500, picture))[0]).toMatchObject({ asked: "about 30 mm", ok: null });
  });

  it("puts the eyes where the page wants them", () => {
    const frame = frameForHead(byId("us"), marks, 1500, picture);
    const eyes = measure(byId("us"), marks, frame).find((m) => m.label.startsWith("Eyes"))!;
    expect(eyes.ok).toBe(true);
    expect(eyes.value / 25.4).toBeCloseTo(1.25, 1);
  });

  it("stays in the picture, and says that the head is too tall when there is no room", () => {
    const tall = { top: 100, eyes: 1700, chin: 3900 };
    const frame = frameForHead(byId("uk"), tall, 1500, picture);
    expect(frame.x >= 0 && frame.y >= 0 && frame.x + frame.width <= 3000 && frame.y + frame.height <= 4000).toBe(true);
    expect(measure(byId("uk"), tall, frame)[0]).toMatchObject({ ok: false });
    expect(measure(byId("uk"), tall, frame)[0]!.value).toBeGreaterThan(34);
  });

  it("keeps its shape when it is made larger or smaller", () => {
    const start = frameForHead(byId("cn"), marks, 1500, picture);
    for (const by of [-10_000, -50, 7, 300, 10_000]) {
      const next = growFrame(start, by, 33 / 48, picture);
      expect(next.width / next.height).toBeCloseTo(33 / 48, 1);
      expect(next.x >= 0 && next.y >= 0 && next.x + next.width <= 3000 && next.y + next.height <= 4000).toBe(true);
    }
    expect(keepRatio({ x: 0, y: 0, width: 999, height: 999 }, 2, { width: 100, height: 400 })).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });

  it("follows a spot of the face when the photo is tilted, and knows when a corner is empty", () => {
    const photo = { width: 1000, height: 1500 };
    const tilt = { ...NO_TURN, angle: 10 };
    const spot = movePoint(photo, NO_TURN, tilt, { x: 400, y: 300 });
    expect(movePoint(photo, tilt, NO_TURN, spot).x).toBeCloseTo(400, 6);
    expect(movePoint(photo, tilt, NO_TURN, spot).y).toBeCloseTo(300, 6);
    const all = turnedSize(photo, tilt);
    expect(insidePhoto({ x: 0, y: 0, width: 1000, height: 1500 }, photo, NO_TURN)).toBe(true);
    expect(insidePhoto({ x: 0, y: 0, ...all }, photo, tilt)).toBe(false);
    expect(insidePhoto({ x: all.width / 2 - 200, y: all.height / 2 - 300, width: 400, height: 600 }, photo, tilt)).toBe(true);
  });

  it("measures nothing for a size without numbers", () => {
    const size = customSize(50, 50, "mm") as PhotoSize;
    expect(measure(size, marks, frameForHead(size, marks, 1500, picture))).toEqual([]);
  });
});

describe("the sheet", () => {
  it("holds as many photos as fit, apart from each other and from the edge", () => {
    const counts = SHEETS.map((sheet) => sheetLayout({ width: 35, height: 45 }, sheet)!.photos.length);
    expect(counts).toEqual([6, 30, 28]); // Letter holds 7 x 4 lying and only 5 x 5 upright
    for (const size of [...PHOTO_SIZES, customSize(25, 25, "mm") as PhotoSize]) {
      for (const sheet of SHEETS) {
        const layout = sheetLayout(size, sheet)!;
        expect([layout.width, layout.height].sort()).toEqual([sheet.width, sheet.height].sort());
        layout.photos.forEach((a, i) => {
          expect(a.x >= SHEET_RULES.margin - 1e-6 && a.y >= SHEET_RULES.margin - 1e-6 && a.x + size.width <= layout.width - SHEET_RULES.margin + 1e-6 && a.y + size.height <= layout.height - SHEET_RULES.margin + 1e-6).toBe(true);
          for (const b of layout.photos.slice(i + 1)) expect(Math.abs(a.x - b.x) >= size.width + SHEET_RULES.gap - 1e-6 || Math.abs(a.y - b.y) >= size.height + SHEET_RULES.gap - 1e-6).toBe(true);
        });
        // A cutting mark on a photo would be printed on the face.
        for (const line of layout.marks) for (const p of layout.photos) {
          const beside = Math.max(line.x1, line.x2) <= p.x + 1e-6 || Math.min(line.x1, line.x2) >= p.x + size.width - 1e-6 || Math.max(line.y1, line.y2) <= p.y + 1e-6 || Math.min(line.y1, line.y2) >= p.y + size.height - 1e-6;
          expect(beside).toBe(true);
        }
      }
    }
  });

  it("holds fewer when asked, and nothing when the photo is too large", () => {
    expect(sheetLayout({ width: 35, height: 45 }, SHEETS[0]!, 4)!.photos).toHaveLength(4);
    expect(sheetLayout({ width: 35, height: 45 }, SHEETS[0]!, 0)!.photos).toHaveLength(1);
    expect(sheetLayout({ width: 35, height: 45 }, SHEETS[0]!, 99)!.photos).toHaveLength(6);
    expect(sheetLayout({ width: 140, height: 148 }, SHEETS[0]!)).toBeNull();
  });

  it("is a PDF in which every photo measures exactly what it should", async () => {
    const jpeg = makeJpeg();
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    for (const [photo, sheet] of [[byId("uk"), SHEETS[1]!], [byId("us"), SHEETS[2]!], [byId("cn"), SHEETS[0]!]] as const) {
      const layout = sheetLayout(photo, sheet)!;
      const task = pdfjs.getDocument({ data: await sheetToPdf(jpeg, photo, layout), verbosity: 0 });
      const page = await (await task.promise).getPage(1);
      const mm = (points: number) => (points * 25.4) / 72;
      const [, , width, height] = page.view as [number, number, number, number];
      expect(mm(width)).toBeCloseTo(layout.width, 2);
      expect(mm(height)).toBeCloseTo(layout.height, 2);

      // Follows the transforms down to each picture, as a printer does.
      const list = await page.getOperatorList();
      const { Util, OPS } = pdfjs;
      let now = [1, 0, 0, 1, 0, 0];
      const saved: number[][] = [];
      const boxes: number[][] = [];
      list.fnArray.forEach((fn, i) => {
        if (fn === OPS.save) saved.push(now);
        else if (fn === OPS.restore) now = saved.pop()!;
        else if (fn === OPS.transform) now = Util.transform(now, list.argsArray[i] as number[]);
        else if (fn === OPS.paintImageXObject) boxes.push(now);
      });
      expect(boxes).toHaveLength(layout.photos.length);
      boxes.forEach((m, i) => {
        expect(mm(m[0]!)).toBeCloseTo(photo.width, 3);
        expect(mm(m[3]!)).toBeCloseTo(photo.height, 3);
        expect(mm(m[4]!)).toBeCloseTo(layout.photos[i]!.x, 3);
        expect(mm(height - m[5]!) - photo.height).toBeCloseTo(layout.photos[i]!.y, 3);
      });
      await task.destroy();
    }
  });
});
