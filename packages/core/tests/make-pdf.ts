import { PDFDocument, type PDFRef } from "pdf-lib";
import { writeOutline } from "../src/pdf-outline";

/** A made-up PDF for tests: page `i` is `200 + i` points wide, says "Title i" and has a bookmark with that name. */
export async function makePdf(pages: number, title = "Page"): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200 + i, 300]).drawText(`${title} ${i + 1}`, { x: 20, y: 20 });
  writeOutline(doc, doc.getPages().map((page, i) => ({ title: `${title} ${i + 1}`, pageRef: page.ref as PDFRef, children: [] })));
  return (await doc.save()) as Uint8Array<ArrayBuffer>;
}
