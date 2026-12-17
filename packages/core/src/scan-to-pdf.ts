/** Puts straightened pages into one PDF. In a file of its own because pdf-lib is loaded on demand. */
import { PDFDocument, PDFName, PDFOperator, PDFOperatorNames as Ops, PDFNumber } from "pdf-lib";
import type { Size } from "./image-crop";
import type { Paper } from "./page-scan";
import { PAGE_SIZES } from "./pdf";

export interface ScanPage extends Size {
  /** Fills the whole page. Otherwise it is centered with a margin. */
  fills: boolean;
  /** A JPEG file, or one bit for each pixel as `packBits` makes it. */
  kind: "jpeg" | "bits";
  data: Uint8Array;
}

const MARGIN = 28; // points, about 1 cm

export async function scansToPdf(pages: readonly ScanPage[], paper: Paper): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("Add at least one photo.");
  const doc = await PDFDocument.create();
  for (const scan of pages) {
    const upright = PAGE_SIZES[paper]!;
    const size = scan.width > scan.height ? { width: upright.height, height: upright.width } : upright;
    const page = doc.addPage([size.width, size.height]);
    const margin = scan.fills ? 0 : MARGIN;
    const scale = Math.min((size.width - 2 * margin) / scan.width, (size.height - 2 * margin) / scan.height);
    // A sheet that fills the page is at most one pixel off its exact shape, so it is drawn to the edges.
    const [w, h] = scan.fills ? [size.width, size.height] : [scan.width * scale, scan.height * scale];
    const [x, y] = [(size.width - w) / 2, (size.height - h) / 2];
    if (scan.kind === "jpeg") {
      page.drawImage(await doc.embedJpg(scan.data), { x, y, width: w, height: h });
      continue;
    }
    const image = doc.context.flateStream(scan.data, {
      Type: "XObject",
      Subtype: "Image",
      Width: scan.width,
      Height: scan.height,
      BitsPerComponent: 1,
      ColorSpace: "DeviceGray",
    });
    const name = page.node.newXObject("Scan", doc.context.register(image));
    const numbers = [w, 0, 0, h, x, y].map((n) => PDFNumber.of(n));
    page.pushOperators(PDFOperator.of(Ops.PushGraphicsState), PDFOperator.of(Ops.ConcatTransformationMatrix, numbers), PDFOperator.of(Ops.DrawObject, [PDFName.of(name.decodeText())]), PDFOperator.of(Ops.PopGraphicsState));
  }
  return doc.save({ useObjectStreams: true });
}
