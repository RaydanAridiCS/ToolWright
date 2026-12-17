import { codePointLabel, type HiddenFinding } from "@toolwright/core/hidden-character-finder";
import { formatInt } from "./format";
import type { TextMark } from "./marked-text";

/** A hidden character as a mark for MarkedText: a short stand-in, because the character itself cannot be seen. */
export const hiddenMark = (f: HiddenFinding): TextMark => ({
  index: f.index,
  length: f.length,
  ...(f.group === "look-alike" ? {} : { stand: f.count > 1 && !f.label.includes("×") ? `${f.label} ×${f.count}` : f.label }),
  title: `${f.name}, ${codePointLabel(f.codePoint)}, at character ${formatInt(f.index + 1)}`,
  detail: f.effect,
});
