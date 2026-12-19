/**
 * The tables on the PDF paper-size pages (/convert/pdf-to-a4 and the others). Every number comes from the page sizes and
 * the placement code that Resize PDF itself uses, so a table cannot say something the tool does not do.
 */
import { MM, resizePlacement, SHEET_NAMES, SHEET_SIZES, type ResizeFit, type SheetSizeId, type Size } from "@toolwright/core/pdf-layout";
import type { PdfSizePair } from "@toolwright/tools";
import type { GuideBlock } from "../content/guides";

type Table = Extract<GuideBlock, { type: "table" }>;

const SETTINGS: readonly { fit: ResizeFit; label: string }[] = [
  { fit: "fit", label: "Fit" },
  { fit: "fill", label: "Fill" },
  { fit: "none", label: "Keep size" },
];

const mm = (points: number) => (points / MM).toFixed(1);
export const percent = (scale: number) => `${(scale * 100).toFixed(1)}%`;
export const inMillimetres = (s: Size) => `${Math.round(s.width / MM)} × ${Math.round(s.height / MM)} mm`;
export const inInches = (s: Size) => `${Number((s.width / 72).toFixed(2))} × ${Number((s.height / 72).toFixed(2))} in`;

/** What happens at two opposite edges: `gap` is the space left at each of them, or what is cut off when below zero. */
export function edge(gap: number): string {
  if (Math.abs(gap / MM) < 0.05) return "Meets the edge";
  return gap > 0 ? `${mm(gap)} mm empty on each` : `${mm(-gap)} mm cut off each`;
}

/** The sizes of the two papers, or of every paper the tool knows when the page takes any size. */
export function sizesTable(pair: PdfSizePair): Table {
  const to = SHEET_SIZES[pair.to];
  if (pair.from) {
    const row = (label: string, id: SheetSizeId) => [`${label}: ${SHEET_NAMES[id]}`, inMillimetres(SHEET_SIZES[id]), inInches(SHEET_SIZES[id])];
    return { type: "table", caption: "Paper sizes", head: ["Paper", "Millimetres", "Inches"], rows: [row("Now", pair.from), row("After", pair.to)] };
  }
  const ids = (Object.keys(SHEET_SIZES) as SheetSizeId[]).filter((id) => id !== pair.to);
  return {
    type: "table",
    caption: `What each paper becomes on ${SHEET_NAMES[pair.to]} (${inMillimetres(to)}, ${inInches(to)}) with Fit`,
    head: ["Paper now", "Size now", "Scale", "Left and right", "Top and bottom"],
    rows: ids.map((id) => {
      const at = resizePlacement(SHEET_SIZES[id], to, "fit");
      return [SHEET_NAMES[id], inMillimetres(SHEET_SIZES[id]), percent(at.scale), edge(at.x), edge(at.y)];
    }),
  };
}

/** Fit, Fill and Keep size: the numbers for one pair of papers, then when to pick each. Without a starting paper there are no numbers to give. */
export function settingsBlocks(pair: PdfSizePair): GuideBlock[] {
  const advice: GuideBlock = { type: "ul", items: SETTINGS.map(({ fit, label }) => `${label}. ${pair.choose[fit]}`) };
  if (!pair.from) return [advice];
  const from = SHEET_SIZES[pair.from];
  const to = SHEET_SIZES[pair.to];
  const numbers: Table = {
    type: "table",
    caption: `${SHEET_NAMES[pair.from]} to ${SHEET_NAMES[pair.to]} with each setting`,
    head: ["Setting", "Scale", "Left and right", "Top and bottom"],
    rows: SETTINGS.map(({ fit, label }) => {
      const at = resizePlacement(from, to, fit);
      return [label, percent(at.scale), edge(at.x), edge(at.y)];
    }),
  };
  return [numbers, advice];
}
