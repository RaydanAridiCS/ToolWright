import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fontFileName, fontFolder, type FontLoader } from "../src/pdf-text";

const FONTSOURCE = join(import.meta.dirname, "..", "..", "..", "apps", "web", "node_modules", "@fontsource");

/** Reads the font files from the installed Fontsource packages, the way the browser fetches them from /fonts/<family>/. */
export const fontsFromDisk: FontLoader = async (subset, weight) => new Uint8Array(readFileSync(join(FONTSOURCE, fontFolder(subset), "files", fontFileName(subset, weight))));

/** Text that PDF.js can read back from a page of the saved file. */
export async function readBack(bytes: Uint8Array, pageNumber = 1): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: bytes.slice(), useWorkerFetch: false, useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  const text = content.items.map((item) => ("str" in item ? item.str : "")).join("");
  await task.destroy();
  return text;
}

export interface ReadItem {
  str: string;
  /** Left end of the text on the unrotated page, in points from the bottom left. */
  x: number;
  y: number;
  width: number;
}

export interface ReadGlyph {
  /** The characters the glyph stands for, as the PDF's ToUnicode map gives them. */
  char: string;
  /** Left edge and baseline of the glyph on an unrotated page, in points (text rise not included). */
  x: number;
  y: number;
}

/**
 * Every glyph PDF.js draws on a page, with where it lands, so tests can check the order glyphs are shown in from left to
 * right whatever order they were written in. Covers the operators the PDF code here writes: Tf, Tm, Tj and TJ.
 */
export async function readGlyphs(bytes: Uint8Array, pageNumber = 1): Promise<ReadGlyph[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: bytes.slice(), useWorkerFetch: false, useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  const page = await doc.getPage(pageNumber);
  const list = await page.getOperatorList();
  const glyphs: ReadGlyph[] = [];
  let size = 0, x = 0, y = 0, scale = 1;
  list.fnArray.forEach((fn, i) => {
    const args = list.argsArray[i] as unknown[];
    if (fn === pdfjs.OPS.setFont) size = args[1] as number;
    else if (fn === pdfjs.OPS.setTextMatrix) {
      const m = args[0] as number[] | undefined;
      const [a, , , , e, f] = Array.isArray(m) || ArrayBuffer.isView(m) ? [...(m as number[])] : (args as number[]);
      scale = a as number; x = e as number; y = f as number;
    } else if (fn === pdfjs.OPS.showText || fn === pdfjs.OPS.showSpacedText) {
      for (const item of args[0] as (number | { unicode: string; width: number })[]) {
        if (typeof item === "number") { x -= (item / 1000) * size * scale; continue; }
        glyphs.push({ char: item.unicode, x, y });
        x += (item.width / 1000) * size * scale;
      }
    }
  });
  await task.destroy();
  return glyphs;
}

/** The characters of the glyphs on one line (baselines within a point of `y`), sorted left to right. */
export function shownLeftToRight(glyphs: ReadGlyph[], y: number): string {
  return glyphs.filter((g) => Math.abs(g.y - y) < 1).sort((a, b) => a.x - b.x).map((g) => g.char).join("");
}

/** The pieces of text PDF.js finds on a page, with where they sit. */
export async function readItems(bytes: Uint8Array, pageNumber = 1): Promise<ReadItem[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: bytes.slice(), useWorkerFetch: false, useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  const items = content.items.flatMap((item) => ("str" in item && item.str !== "" ? [{ str: item.str, x: item.transform[4] as number, y: item.transform[5] as number, width: item.width }] : []));
  await task.destroy();
  return items;
}
