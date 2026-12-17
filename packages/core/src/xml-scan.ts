/**
 * Goes through XML once, from start to end, and reports tags and text. It builds no tree, so it copes with the sheet of
 * a large workbook, and it needs no DOM, so it runs in a worker. It does not check whether the XML is valid.
 */
const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const unescapeXml = (text: string) =>
  text.includes("&")
    ? text.replace(
        /&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos));/gi,
        (all, dec?: string, hex?: string, name?: string) => {
          if (name) return ENTITIES[name.toLowerCase()]!;
          const code = dec ? Number(dec) : parseInt(hex!, 16);
          return code > 0 &&
            code <= 0x10ffff &&
            !(code >= 0xd800 && code < 0xe000)
            ? String.fromCodePoint(code)
            : all;
        },
      )
    : text;

export interface XmlHandler {
  /** `attrs` is the raw text after the name; read it with attr(). Called for <a> and for <a/>. */
  open?(name: string, attrs: string): void;
  close?(name: string): void;
  text?(text: string): void;
  /** Set it to true to stop early. */
  done?: boolean;
}

/** Names come without their prefix: "row" for both <row> and <x:row>. */
export function scanXml(xml: string, on: XmlHandler): void {
  let at = 0;
  while (!on.done) {
    const lt = xml.indexOf("<", at);
    const textEnd = lt < 0 ? xml.length : lt;
    if (on.text && textEnd > at) on.text(unescapeXml(xml.slice(at, textEnd)));
    if (lt < 0) return;
    const next = xml.charCodeAt(lt + 1);
    if (next === 33 || next === 63) {
      const cdata = xml.startsWith("<![CDATA[", lt);
      const end = cdata
        ? "]]>"
        : xml.startsWith("<!--", lt)
          ? "-->"
          : next === 63
            ? "?>"
            : ">";
      const stop = xml.indexOf(end, lt + (cdata ? 9 : 2));
      if (stop < 0) return;
      if (cdata) on.text?.(xml.slice(lt + 9, stop));
      at = stop + end.length;
      continue;
    }
    // A ">" inside a quoted value does not end the tag.
    let gt = xml.indexOf(">", lt + 1);
    for (let quote = 0, i = lt + 1; gt >= 0; gt = xml.indexOf(">", gt + 1)) {
      for (; i < gt; i++) {
        const c = xml.charCodeAt(i);
        if (quote ? c === quote : c === 34 || c === 39) quote = quote ? 0 : c;
      }
      if (!quote) break;
    }
    if (gt < 0) return;
    at = gt + 1;

    const closing = next === 47;
    let end = lt + (closing ? 2 : 1);
    let from = end;
    for (; end < gt; end++) {
      const c = xml.charCodeAt(end);
      if (c === 58) from = end + 1;
      else if (c <= 32 || c === 47) break;
    }
    const name = xml.slice(from, end);
    if (closing) on.close?.(name);
    else {
      const empty = xml.charCodeAt(gt - 1) === 47;
      on.open?.(name, xml.slice(end, empty ? gt - 1 : gt));
      if (empty) on.close?.(name);
    }
  }
}

const PATTERNS = new Map<string, RegExp>();

/** One attribute out of the raw text of a tag, or undefined. A prefix in front of the name is ignored. */
export function attr(attrs: string, name: string): string | undefined {
  if (!attrs) return undefined;
  let pattern = PATTERNS.get(name);
  if (!pattern)
    PATTERNS.set(
      name,
      (pattern = new RegExp(
        `\\s(?:[\\w-]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
      )),
    );
  const m = pattern.exec(attrs);
  return m ? unescapeXml(m[1] ?? m[2] ?? "") : undefined;
}
