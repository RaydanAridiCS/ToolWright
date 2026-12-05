// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { docxToMarkdown } from "../src/shared/docx-markdown";

// Under Node, Mammoth uses its Node unzip, which takes a Buffer; the browser build the site ships takes an ArrayBuffer
// (that path is covered by e2e/word-to-markdown.spec.ts). Only the input format is adapted; everything else is real.
vi.mock("mammoth", async () => {
  const real = (await vi.importActual<{ default: typeof import("mammoth") }>("mammoth")).default;
  return { default: { ...real, convertToHtml: (input: { arrayBuffer: ArrayBuffer }, options?: Parameters<typeof real.convertToHtml>[1]) => real.convertToHtml({ buffer: Buffer.from(input.arrayBuffer) }, options) } };
});
import { sampleDocx } from "./fixtures/docx";

const convert = (bytes: Uint8Array, links = true, name = "report.docx") => docxToMarkdown(name, bytes.slice().buffer, { links });

describe("Word to Markdown", () => {
  it("keeps headings, emphasis, links, lists and tables from a real .docx", async () => {
    const result = await convert(sampleDocx());
    expect(result.markdown).toContain("# Quarterly report");
    expect(result.markdown).toContain("# Summary");
    expect(result.markdown).toContain("Revenue grew in **every region** and the private figure is 98765. See [the details](https://example.com/details) and *notes*.");
    expect(result.markdown).toMatch(/- Faster start-up\n- Smaller downloads/);
    expect(result.markdown).toMatch(/\| \*\*Item\*\* \| \*\*Amount\*\* \|\n\| -+ \| -+ \|\n\| Apples \| 12\.50 \|/);
    expect(result.html).toContain("<h1>");
    expect(result.markdown.length).toBeLessThan(result.html.length);
  });

  it("keeps only link text when links are turned off", async () => {
    const result = await convert(sampleDocx(), false);
    expect(result.markdown).toContain("See the details and");
    expect(result.markdown).not.toContain("https://example.com");
  });

  it("rejects old .doc files and damaged documents with a clear message", async () => {
    await expect(convert(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4]), true, "old.doc")).rejects.toThrow(/old \.doc/);
    await expect(convert(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 9, 9]))).rejects.toThrow(/could not be read/);
  });
});
