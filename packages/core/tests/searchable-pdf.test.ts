import { PDFDocument, degrees } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { addSearchableText, normalizeOcrTextStream } from "../src/searchable-pdf";
import { readBack, readItems } from "./pdf-read-back";

async function layer() {
  const doc = await PDFDocument.create();
  doc.addPage([100, 50]).drawText("SEARCHABLE 12345", { x: 10, y: 20, size: 6 });
  return doc.save();
}

describe("searchable PDF text layers", () => {
  it("normalizes mirrored Arabic without reversing numbers or separating combining marks", () => {
    const hex = (text: string) => Array.from(text, (char) => char.charCodeAt(0).toString(16).padStart(4, "0")).join("");
    const input = `BT 3 Tr -1 0 0 1 200 100 Tm /f-0-0 20 Tf 100 Tz [ <${hex("مَرْحَبًا 12345 ١٢٣٤٥")}> ] TJ ET`;
    const normalized = normalizeOcrTextStream(input);
    expect(normalized).toContain(`1 0 0 1 -10 100 Tm`);
    expect(normalized).toContain(hex("ابًحَرْمَ 12345 ١٢٣٤٥"));
    expect(normalized).toContain(`/ActualText <FEFF${hex("مَرْحَبًا 12345 ١٢٣٤٥ ")}>`);
    const latin = "BT 1 0 0 1 20 30 Tm /f-0-0 20 Tf [<00480065>] TJ ET";
    expect(normalizeOcrTextStream(latin)).toBe(latin);
  });
  it("keeps pages and metadata and makes an embedded invisible layer extractable", async () => {
    const doc = await PDFDocument.create();
    doc.setTitle("Original scan");
    doc.addPage([400, 300]);
    doc.addPage([200, 500]).drawText("Existing text");
    const output = await addSearchableText(await doc.save(), [await layer(), null]);
    const result = await PDFDocument.load(output);
    expect(result.getTitle()).toBe("Original scan");
    expect(result.getPages().map((page) => page.getSize())).toEqual([{ width: 400, height: 300 }, { width: 200, height: 500 }]);
    expect(await readBack(output)).toContain("SEARCHABLE 12345");
    expect(await readBack(output, 2)).toBe("Existing text");
  });

  it.each([0, 90, 180, 270])("aligns a layer with a cropped page rotated %s degrees", async (rotation) => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([500, 600]);
    page.setCropBox(20, 30, 200, 300);
    page.setRotation(degrees(rotation));
    const output = await addSearchableText(await doc.save(), [await layer()]);
    const result = (await PDFDocument.load(output)).getPage(0);
    expect(result.getCropBox()).toEqual({ x: 20, y: 30, width: 200, height: 300 });
    expect(result.getRotation().angle).toBe(rotation);
    const positions: Record<number, [number, number]> = { 0: [40, 150], 90: [140, 60], 180: [200, 210], 270: [100, 300] };
    const [text] = await readItems(output);
    expect(text?.str).toBe("SEARCHABLE 12345");
    expect(text?.x).toBeCloseTo(positions[rotation]![0]);
    expect(text?.y).toBeCloseTo(positions[rotation]![1]);
  });

  it("rejects missing or multi-page layers and stops between pages on cancellation", async () => {
    const doc = await PDFDocument.create();
    doc.addPage(); doc.addPage();
    const bytes = await doc.save();
    await expect(addSearchableText(bytes, [null])).rejects.toThrow("number");
    await expect(addSearchableText(bytes, [bytes, null])).rejects.toThrow("exactly one");
    const stop = new AbortController();
    await expect(addSearchableText(bytes, [await layer(), null], { signal: stop.signal, onProgress: () => stop.abort() })).rejects.toThrow("Cancelled");
  });
});
