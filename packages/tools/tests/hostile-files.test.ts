// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { docxToMarkdown } from "../src/shared/docx-markdown";
import { sanitizeMarkdownHtml } from "../src/shared/markdown-sanitize";
import { readPptx } from "../src/shared/pptx-reader";
import { sanitizeSvg } from "../src/shared/svg-sanitize";
import { createWatchdog } from "../src/shared/worker-watchdog";

const TOOLS_DIR = join(import.meta.dirname, "..", "src", "tools");

describe("hostile files: SVG, Markdown, Office containers and worker watchdogs", () => {
  it("blocks SVG entity expansion and strips scripts, event handlers and foreignObject", () => {
    const entityBomb = `<!DOCTYPE svg [<!ENTITY x "boom">]><svg xmlns="http://www.w3.org/2000/svg"><text>&x;</text></svg>`;
    expect(() => sanitizeSvg(entityBomb)).toThrow(/<!ENTITY>/i);

    const xssSvg = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><foreignObject><div>bad</div></foreignObject><circle cx="10" cy="10" r="5" onclick="alert(3)"/></svg>`;
    const clean = sanitizeSvg(xssSvg);
    expect(clean).not.toMatch(/<script|onload|onclick|foreignObject/i);
    expect(clean).toContain("<circle");
  });

  it("hardens Markdown preview HTML against XSS, forms, inline styles and reverse tabnabbing", () => {
    const hostile = [
      `<p>Hello</p>`,
      `<script>alert(1)</script>`,
      `<img src="x" onerror="alert(2)">`,
      `<a href="javascript:alert(3)">evil</a>`,
      `<a href="https://example.com" target="_blank">safe link</a>`,
      `<form action="https://phish.example"><input name="pw"><button>Submit</button></form>`,
      `<div style="position:fixed;inset:0">overlay</div>`,
      `<style>body{display:none}</style>`,
    ].join("");

    const clean = sanitizeMarkdownHtml(hostile);
    expect(clean).toContain("<p>Hello</p>");
    expect(clean).not.toMatch(/<script|onerror|javascript:|<form|<input|<button|<style|\bstyle=/i);
    expect(clean).toMatch(/<a[^>]+href="https:\/\/example\.com"[^>]+rel="noopener noreferrer"/i);
  });

  it("refuses a .docx zip bomb before Mammoth decompresses it", async () => {
    const zeros = new Uint8Array(512 * 1024);
    const bomb = zipSync({ "word/document.xml": zeros }, { level: 9 });
    await expect(
      docxToMarkdown("bomb.docx", bomb.buffer.slice(bomb.byteOffset, bomb.byteOffset + bomb.byteLength), { links: true }),
    ).rejects.toThrow(/zip bomb|compression ratio/i);
  });

  it("refuses a .pptx zip bomb and a .pptx containing XML entity declarations", () => {
    const zeros = new Uint8Array(512 * 1024);
    const bomb = zipSync({ "ppt/presentation.xml": zeros }, { level: 9 });
    expect(() => readPptx("bomb.pptx", bomb)).toThrow(/zip bomb|compression ratio/i);

    const entityPptx = zipSync({
      "ppt/presentation.xml": new TextEncoder().encode(
        `<!DOCTYPE p [<!ENTITY x "boom">]><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldIdLst/></p:presentation>`,
      ),
    });
    expect(() => readPptx("entity.pptx", entityPptx)).toThrow(/<!ENTITY>/i);
  });

  it("triggers watchdog timeout on inactivity and resets on bump()", () => {
    vi.useFakeTimers();
    try {
      const fired = vi.fn();
      const wd = createWatchdog(1000, fired);
      vi.advanceTimersByTime(600);
      expect(fired).not.toHaveBeenCalled();
      wd.bump();
      vi.advanceTimersByTime(600);
      expect(fired).not.toHaveBeenCalled();
      vi.advanceTimersByTime(500);
      expect(fired).toHaveBeenCalledTimes(1);
      wd.clear();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ensures no tool passes SVG to dangerouslySetInnerHTML", () => {
    const offenders: string[] = [];
    // These two show text as HTML, and only after the shared sanitizer, which lets no SVG through.
    const sanitized = ["markdown-preview", "ai-text-to-word"];
    for (const slug of sanitized) expect(readFileSync(join(TOOLS_DIR, slug, "Tool.tsx"), "utf8"), slug).toContain("sanitizeMarkdownHtml(");
    for (const slug of readdirSync(TOOLS_DIR)) {
      const toolFile = join(TOOLS_DIR, slug, "Tool.tsx");
      let src: string;
      try {
        src = readFileSync(toolFile, "utf8");
      } catch {
        continue;
      }
      if (src.includes("dangerouslySetInnerHTML") && !sanitized.includes(slug)) {
        offenders.push(slug);
      }
    }
    expect(offenders).toEqual([]);
  });
});
