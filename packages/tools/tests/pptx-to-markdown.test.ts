import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { slidesToMarkdown } from "@toolwright/core/pptx-markdown";
import { readPptx } from "../src/shared/pptx-reader";
import { samplePptx } from "./fixtures/pptx";

const SLIDE_2 = [
  "## Slide 2: Goals & risks",
  "- Grow **signups** by 20%\n   - In every region\n- Read [the brief](https://example.com/brief)\n1. Hire two engineers\n2. Open the Berlin office",
  "| Market | Target |\n| --- | --- |\n| Germany | 1,200 |",
  "*Image: Map of the three regions*",
  "> **Notes:** Mention the private figure 98765.\n> Then take questions.",
].join("\n\n");

describe("PowerPoint to Markdown", () => {
  it("reads slides in presentation order with titles, nested and numbered lists, links, a table, alt text and notes", () => {
    const { slides, charts } = readPptx("deck.pptx", samplePptx());
    expect(slides.map((slide) => [slide.number, slide.hidden])).toEqual([[1, false], [2, false], [3, true]]);
    expect(charts).toBe(0);
    const { markdown, stats } = slidesToMarkdown(slides);
    // The slide-number placeholder repeats on every slide, so it is left out.
    expect(markdown).toBe(`## Slide 1: Launch plan\n\nSpring 2027\n\n${SLIDE_2}\n`);
    expect(stats).toEqual({ slides: 2, hiddenSkipped: 1, listItems: 5, tables: 1, notes: 1, images: 1 });
  });

  it("follows the options for numbers, notes, pictures and hidden slides", () => {
    const { slides } = readPptx("deck.pptx", samplePptx());
    const { markdown } = slidesToMarkdown(slides, { slideNumbers: false, notes: false, images: false, hidden: true });
    expect(markdown).toContain("## Launch plan\n\nSpring 2027\n\n## Goals & risks\n\n- Grow");
    expect(markdown).not.toContain("98765");
    expect(markdown).not.toContain("Image:");
    expect(markdown.trimEnd().endsWith("## Backup numbers")).toBe(true);
  });

  it("refuses old .ppt files, other files and damaged archives with a message to act on", () => {
    expect(() => readPptx("old.ppt", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]))).toThrow(/old \.ppt/);
    expect(() => readPptx("notes.pptx", strToU8("plain text"))).toThrow(/not a PowerPoint/);
    expect(() => readPptx("word.pptx", zipSync({ "word/document.xml": strToU8("<w/>") }))).toThrow(/not a PowerPoint presentation/);
    expect(() => readPptx("broken.pptx", new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9, 9]))).toThrow(/could not be opened/);
  });
});
