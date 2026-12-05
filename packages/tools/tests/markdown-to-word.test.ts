// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { markdownToWord } from "@toolwright/core/markdown-to-word";
import { docxToMarkdown } from "../src/shared/docx-markdown";

// Mammoth under Node takes a Buffer (see docx-markdown.test.ts); only the input format is adapted.
vi.mock("mammoth", async () => {
  const real = (await vi.importActual<{ default: typeof import("mammoth") }>("mammoth")).default;
  return { default: { ...real, convertToHtml: (input: { arrayBuffer: ArrayBuffer }, options?: Parameters<typeof real.convertToHtml>[1]) => real.convertToHtml({ buffer: Buffer.from(input.arrayBuffer) }, options) } };
});

const SAMPLE = [
  "# Quarterly report",
  "",
  "Revenue grew in **every region** and *notes*. See [the details](https://example.com/details) and `code`.",
  "",
  "## Highlights",
  "",
  "- Faster start-up",
  "- Smaller downloads",
  "  - Nested",
  "",
  "3. Third",
  "4. Fourth",
  "",
  "- [x] Done",
  "",
  "> Quoted",
  "",
  "| Item | Amount |",
  "| ---- | -----: |",
  "| Apples | 12.50 |",
  "",
  "```",
  "  indented code",
  "```",
  "",
  "مرحبا بالعالم",
].join("\n");

const xml = (data: Uint8Array, name: string) => strFromU8(unzipSync(data)[name]!);

describe("markdownToWord", () => {
  it("writes Word heading styles, lists, a table, a link, code and right-to-left text", async () => {
    const { data, stats } = await markdownToWord(SAMPLE);
    expect(stats).toMatchObject({ headings: 2, lists: 4, tables: 1, codeBlocks: 1 });
    const body = xml(data, "word/document.xml");
    expect(body).toContain('<w:pStyle w:val="Heading1"/>');
    expect(body).toContain('<w:pStyle w:val="Heading2"/>');
    expect(body).toContain("<w:tblHeader/>");
    expect(body).toMatch(/<w:jc w:val="right"\/>[\s\S]*12\.50/);
    expect(body).toContain('<w:t xml:space="preserve">  indented code</w:t>');
    expect(body).toContain("☒ ");
    expect(body).toContain("<w:bidi/>");
    expect(xml(data, "word/_rels/document.xml.rels")).toContain('Target="https://example.com/details"');
    const numbering = xml(data, "word/numbering.xml");
    expect(numbering).toContain('<w:start w:val="3"/>');
    expect(xml(data, "docProps/core.xml")).toContain("<dc:title>Quarterly report</dc:title>");
  });

  it("round-trips through Word to Markdown with its structure intact", async () => {
    const { data } = await markdownToWord(SAMPLE);
    const back = (await docxToMarkdown("report.docx", data.slice().buffer, { links: true })).markdown;
    expect(back).toContain("# Quarterly report");
    expect(back).toContain("## Highlights");
    expect(back).toContain("Revenue grew in **every region** and *notes*. See [the details](https://example.com/details)");
    expect(back).toMatch(/- Faster start-up\n- Smaller downloads/);
    expect(back).toMatch(/\| \*\*Item\*\* \| \*\*Amount\*\* \|/);
    expect(back).toContain("| Apples | 12.50 |");
    expect(back).toContain("مرحبا بالعالم");
  });

  it("refuses empty Markdown", async () => {
    await expect(markdownToWord(" \n")).rejects.toThrow(/Add some Markdown/);
  });
});
