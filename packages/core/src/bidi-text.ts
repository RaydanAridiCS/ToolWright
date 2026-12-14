/**
 * Right-to-left text for the PDF tools: which script a character belongs to, which way a paragraph runs, and the
 * order its pieces are shown in on one line (the Unicode Bidirectional Algorithm, UAX #9, through bidi-js).
 *
 * Shaping (Arabic joining forms and ligatures) and measuring need a font, so they live in pdf-text.ts, which calls this
 * file. Nothing here touches the DOM, the network or a font.
 */
import bidiFactory, { type Bidi } from "bidi-js";

export { hasRtl, rtlScriptOf, rtlScriptsIn, type RtlScript } from "./rtl-script";

export type TextDirection = "ltr" | "rtl";

let shared: Bidi | undefined;
const bidi = () => (shared ??= bidiFactory());

/** A paragraph's direction, from its first strong letter (rules P2 and P3). `fallback` (left to right) when it has none. */
export function paragraphDirection(text: string, fallback: TextDirection = "ltr"): TextDirection {
  const { paragraphs } = bidi().getEmbeddingLevels(text);
  if ((paragraphs[0]?.level ?? 0) % 2 === 1) return "rtl";
  // Level 0 means a left-to-right letter came first, or that there is no strong letter at all.
  if (fallback === "ltr") return "ltr";
  const b = bidi();
  return [...text].some((ch) => b.getBidiCharTypeName(ch) === "L") ? "ltr" : fallback;
}

/** A piece of one line with a single direction. */
export interface VisualRun {
  /** The piece in logical (typed) order, with brackets already mirrored when it runs right to left. */
  text: string;
  /** Where the piece starts and ends in the line, in UTF-16 code units (end exclusive). */
  start: number;
  end: number;
  rtl: boolean;
}

/**
 * Splits one line into runs and puts the runs in display order, left to right. A right-to-left run keeps its
 * characters in logical order, because the shaper needs them that way (it joins the letters, then reverses them).
 * Digits inside Arabic or Hebrew come out as their own left-to-right run, so 123 stays 123.
 */
export function visualRuns(line: string, direction?: TextDirection): VisualRun[] {
  if (line === "") return [];
  const b = bidi();
  const levels = b.getEmbeddingLevels(line, direction ?? "auto");
  const order = b.getReorderedIndices(line, levels);
  const mirrored = b.getMirroredCharactersMap(line, levels.levels);
  const runs: VisualRun[] = [];
  let i = 0;
  while (i < order.length) {
    const first = order[i] as number;
    const level = levels.levels[first] as number;
    const rtl = level % 2 === 1;
    let j = i + 1;
    // A run continues while the level stays the same and the logical index keeps stepping the same way.
    while (j < order.length && levels.levels[order[j] as number] === level && (order[j] as number) === (order[j - 1] as number) + (rtl ? -1 : 1)) j++;
    const start = rtl ? (order[j - 1] as number) : first;
    const end = (rtl ? first : (order[j - 1] as number)) + 1;
    let text = "";
    for (let k = start; k < end; k++) text += mirrored.get(k) ?? line[k];
    runs.push({ text, start, end, rtl });
    i = j;
  }
  return runs;
}
