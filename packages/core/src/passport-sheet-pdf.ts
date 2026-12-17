/** The print sheet of the Passport Photo Maker as a PDF. In a file of its own because pdf-lib is loaded on demand. */
import { PDFDocument, PrintScaling, rgb } from "pdf-lib";
import type { Size } from "./image-crop";
import type { SheetLayout } from "./passport-photo";

const POINTS_PER_MM = 72 / 25.4;

/** `photo` is the size of one photo in millimetres. The picture is stored once and drawn in every place. */
export async function sheetToPdf(jpeg: Uint8Array, photo: Size, layout: SheetLayout): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Photos to print");
  // Asks the print window for the real size instead of "fit to page". Some viewers ignore it.
  doc.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  const pt = (mm: number) => mm * POINTS_PER_MM;
  const page = doc.addPage([pt(layout.width), pt(layout.height)]);
  const image = await doc.embedJpg(jpeg);
  // A PDF counts from the bottom, the layout from the top.
  for (const { x, y } of layout.photos) page.drawImage(image, { x: pt(x), y: pt(layout.height - y - photo.height), width: pt(photo.width), height: pt(photo.height) });
  for (const { x1, y1, x2, y2 } of layout.marks) {
    page.drawLine({ start: { x: pt(x1), y: pt(layout.height - y1) }, end: { x: pt(x2), y: pt(layout.height - y2) }, thickness: 0.4, color: rgb(0, 0, 0) });
  }
  return doc.save();
}
