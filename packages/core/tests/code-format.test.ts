import { describe, expect, it } from "vitest";
import { CODE_FORMAT_LIMITS, computeByteDelta, minifyHtmlCore } from "../src/code-format";
import { transformCode } from "../src/code-format-engine";

describe("HTML formatter and minifier", () => {
  it("formats messy HTML with 2-space, 4-space and tab indentation", async () => {
    const raw = "<!doctype html><html><head><title>Hi</title></head><body><main><h1>Hello</h1><p>World</p></main></body></html>";
    const formatted2 = await transformCode("html", raw, { action: "format", indent: "2", printWidth: 80 });
    expect(formatted2).toContain("  <head>");
    expect(formatted2).toContain("<h1>Hello</h1>");

    const formattedTab = await transformCode("html", raw, { action: "format", indent: "tab", printWidth: 80 });
    expect(formattedTab).toContain("\t<head>");
  });

  it("minifies HTML, strips comments, preserves <pre> whitespace, and never returns larger output", async () => {
    const raw = `
      <!-- header comment -->
      <section class="card"   id="intro">
        <h1>Title</h1>
        <pre>  keep   spacing\n    here  </pre>
      </section>
    `;
    const minified = await transformCode("html", raw, { action: "minify" });
    expect(minified).not.toContain("header comment");
    expect(minified).toContain("<pre>  keep   spacing\n    here  </pre>");
    expect(minified.length).toBeLessThan(raw.length);

    const alreadyTiny = "<p>a</p>";
    expect(minifyHtmlCore(alreadyTiny)).toBe(alreadyTiny);
  });

  it("reports a syntax error with line and column for invalid HTML", async () => {
    await expect(
      transformCode("html", "<div>\n  <span>oops</div>\n", { action: "format" }),
    ).rejects.toThrow(/HTML syntax error \(Line \d+, column \d+\)/);
  });
});

describe("CSS formatter and minifier", () => {
  it("formats CSS with chosen indentation and line width", async () => {
    const raw = ".btn{color:#111;padding:8px 16px;border:1px solid #000;}";
    const formatted = await transformCode("css", raw, { action: "format", indent: "4", printWidth: 80 });
    expect(formatted).toContain("    color: #111;");
    expect(formatted).toContain("    padding: 8px 16px;");
  });

  it("minifies CSS structurally and shrinks size", async () => {
    const raw = `
      /* primary button */
      .button {
        margin-top: 10px;
        margin-right: 10px;
        margin-bottom: 10px;
        margin-left: 10px;
        color: #ffffff;
      }
    `;
    const minified = await transformCode("css", raw, { action: "minify" });
    expect(minified).not.toContain("primary button");
    expect(minified).toContain("margin:10px");
    expect(minified).toContain("color:#fff");
    expect(minified.length).toBeLessThan(raw.length);
  });

  it("reports a syntax error with line and column for invalid CSS", async () => {
    await expect(
      transformCode("css", ".card {\n  color: red;\n", { action: "format" }),
    ).rejects.toThrow(/CSS syntax error \(Line \d+, column \d+\)/);

    await expect(
      transformCode("css", ".card {\n  color: red;\n", { action: "minify" }),
    ).rejects.toThrow(/CSS syntax error \(Line \d+, column \d+\)/);
  });
});

describe("JavaScript formatter and minifier", () => {
  it("formats modern JavaScript and JSX with quote and indent options", async () => {
    const raw = 'const greet=(name)=>{const msg="hello "+name;return msg};export default greet;';
    const doubleQuotes = await transformCode("javascript", raw, {
      action: "format",
      indent: "2",
      printWidth: 80,
      singleQuote: false,
    });
    expect(doubleQuotes).toContain('"hello " + name');

    const singleQuotes = await transformCode("javascript", raw, {
      action: "format",
      indent: "2",
      printWidth: 80,
      singleQuote: true,
    });
    expect(singleQuotes).toContain("'hello ' + name");

    const jsx = "export function Card({title}){return <section><h2>{title}</h2></section>;}";
    const formattedJsx = await transformCode("javascript", jsx, { action: "format" });
    expect(formattedJsx).toContain("<h2>{title}</h2>");
  });

  it("minifies JavaScript with name mangling off by default and optional mangling when enabled", async () => {
    const raw = `
      // calculate total price
      export function calculateTotal(unitPrice, quantity) {
        const subtotal = unitPrice * quantity;
        return subtotal + 0;
      }
    `;
    const safeMin = await transformCode("javascript", raw, { action: "minify", mangle: false });
    expect(safeMin).not.toContain("calculate total price");
    expect(safeMin).toContain("unitPrice");
    expect(safeMin.length).toBeLessThan(raw.length);

    const mangledMin = await transformCode("javascript", raw, { action: "minify", mangle: true });
    expect(mangledMin.length).toBeLessThanOrEqual(safeMin.length);
    expect(mangledMin).not.toContain("unitPrice");
  });

  it("reports a syntax error with line and column for invalid JavaScript", async () => {
    await expect(
      transformCode("javascript", "const a = 1;\nfunction broken( {\n  return a;\n}", { action: "format" }),
    ).rejects.toThrow(/JavaScript syntax error \(Line \d+, column \d+\)/);

    await expect(
      transformCode("javascript", "const a = 1;\nfunction broken( {\n  return a;\n}", { action: "minify" }),
    ).rejects.toThrow(/JavaScript syntax error \(Line \d+, column \d+\)/);
  });
});

describe("limits and byte delta", () => {
  it("rejects empty and oversized input", async () => {
    await expect(transformCode("html", "   ", { action: "format" })).rejects.toThrow(/Paste some HTML/);
    await expect(
      transformCode("javascript", "a".repeat(CODE_FORMAT_LIMITS.maxChars + 1), { action: "minify" }),
    ).rejects.toThrow(/limit/);
  });

  it("computes UTF-8 byte deltas accurately", () => {
    const delta = computeByteDelta("hello world   ", "hello world");
    expect(delta.inputBytes).toBe(14);
    expect(delta.outputBytes).toBe(11);
    expect(delta.savedBytes).toBe(3);
  });
});
