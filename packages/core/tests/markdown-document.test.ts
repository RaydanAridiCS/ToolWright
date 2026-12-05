import { describe, expect, it } from "vitest";
import { decodeEntities, documentStats, documentTitle, inlineText, parseMarkdownDocument, safeHref } from "../src/markdown-document";

describe("parseMarkdownDocument", () => {
  it("reads headings, styled text, links, lists, code, quotes, tables and rules", () => {
    const doc = parseMarkdownDocument([
      "# Report *one*",
      "",
      "Plain **bold** *italic* ~~gone~~ `x<y` &amp; [site](https://example.com) and [local](./a.md).  ",
      "Next line",
      "",
      "- [x] done",
      "- [ ] open",
      "  - nested",
      "",
      "3. three",
      "4. four",
      "",
      "> quoted",
      "",
      "| A | B |",
      "|:-|-:|",
      "| 1 | **2** |",
      "",
      "```js",
      "let a\t= 1;",
      "```",
      "",
      "---",
    ].join("\n"));
    expect(doc.map((b) => b.kind)).toEqual(["heading", "paragraph", "list", "list", "quote", "table", "code", "rule"]);
    const heading = doc[0]!;
    expect(heading.kind === "heading" && heading.inlines).toEqual([{ text: "Report " }, { text: "one", italic: true }]);
    const para = doc[1]!;
    if (para.kind !== "paragraph") throw new Error("expected a paragraph");
    expect(para.inlines).toContainEqual({ text: "bold", bold: true });
    expect(para.inlines).toContainEqual({ text: "gone", strike: true });
    expect(para.inlines).toContainEqual({ text: "x<y", code: true });
    expect(para.inlines).toContainEqual({ text: "site", href: "https://example.com" });
    // A relative link keeps its text but loses the address.
    expect(inlineText(para.inlines)).toContain("& site and local.\nNext line");
    const tasks = doc[2]!;
    if (tasks.kind !== "list") throw new Error("expected a list");
    expect(tasks.items.map((i) => i.checked)).toEqual([true, false]);
    expect(tasks.items[1]!.blocks.map((b) => b.kind)).toEqual(["paragraph", "list"]);
    const ordered = doc[3]!;
    expect(ordered.kind === "list" && [ordered.ordered, ordered.start]).toEqual([true, 3]);
    const table = doc[5]!;
    if (table.kind !== "table") throw new Error("expected a table");
    expect(table.align).toEqual(["left", "right"]);
    expect(table.rows[0]![1]).toEqual([{ text: "2", bold: true }]);
    const code = doc[6]!;
    expect(code.kind === "code" && [code.lang, code.text]).toEqual(["js", "let a    = 1;"]);
  });

  it("keeps raw HTML as text and drops unsafe links", () => {
    const doc = parseMarkdownDocument('<div onclick="x()">Hello <b>there</b></div>\n\n[x](javascript:alert(1)) ![logo](https://e.com/a.png)');
    expect(doc.map((b) => b.kind === "paragraph" && inlineText(b.inlines))).toEqual(["Hello there", "x [Image: logo]"]);
    expect(JSON.stringify(doc)).not.toContain("javascript");
    expect(safeHref(" mailto:a@b.c ")).toBe("mailto:a@b.c");
    expect(safeHref("data:text/html,x")).toBeUndefined();
  });

  it("decodes character references", () => {
    expect(decodeEntities("&lt;b&gt; &#8212; &#x2014; &copy; &bogus;")).toBe("<b> — — © &bogus;");
  });

  it("finds the title and counts what the document holds", () => {
    const doc = parseMarkdownDocument("## Intro\n\n# Main title\n\nTwo words.\n\n| a |\n|-|\n| b c |\n");
    expect(documentTitle(doc)).toBe("Main title");
    expect(documentStats(doc)).toEqual({ headings: 2, paragraphs: 1, lists: 0, tables: 1, codeBlocks: 0, words: 8 });
  });

  it("refuses text longer than the limit", () => {
    expect(() => parseMarkdownDocument("a".repeat(400_001))).toThrow(/too long/);
  });
});
