import { describe, expect, it } from "vitest";
import { checkDocxFile, DOCX_MAX_MB, summarizeWarnings, tidyWordMarkdown } from "../src/word-to-markdown";

const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
const OLE = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

describe("Word to Markdown checks", () => {
  it("accepts a zip-based .docx and explains every rejection", () => {
    expect(() => checkDocxFile("report.docx", 1000, ZIP)).not.toThrow();
    expect(() => checkDocxFile("report.docx", 0, ZIP)).toThrow(/empty/);
    expect(() => checkDocxFile("report.docx", (DOCX_MAX_MB + 1) * 1024 * 1024, ZIP)).toThrow(/smaller than 100 MB/);
    expect(() => checkDocxFile("old.doc", 1000, OLE)).toThrow(/old \.doc file/);
    expect(() => checkDocxFile("renamed.docx", 1000, OLE)).toThrow(/old \.doc file/);
    expect(() => checkDocxFile("notes.docx", 1000, new TextEncoder().encode("hello"))).toThrow(/not a Word \.docx/);
  });

  it("tidies blank lines, empty emphasis and trailing spaces", () => {
    expect(tidyWordMarkdown("# Title\r\n\r\n\r\n\r\nText  \n****\n\n\n- item\n")).toBe("# Title\n\nText\n\n- item\n");
    expect(tidyWordMarkdown("  \n\n")).toBe("");
    expect(tidyWordMarkdown("**a** **b** and ** ** gone")).toBe("**a** **b** and  gone\n");
  });

  it("groups repeated warnings", () => {
    expect(summarizeWarnings(["Unrecognised style: Quote", "Unrecognised style: Quote", "Unrecognised style: Caption"])).toEqual([
      "Unrecognised style: Quote (2 times)",
      "Unrecognised style: Caption",
    ]);
    expect(summarizeWarnings(["a", "b", "c"], 2)).toEqual(["a", "b"]);
  });
});
