import { describe, expect, it } from "vitest";
import { aiTextToHtml, aiTextToPlain, cleanAiText, prefersHtml, type AiTextOptions } from "../src/ai-text";

const plain = (md: string, options: Partial<AiTextOptions> = {}, out = {}) => aiTextToPlain(cleanAiText(md, options).blocks, out);
const html = (md: string, options: Partial<AiTextOptions> = {}) => aiTextToHtml(cleanAiText(md, options).blocks);
const removed = (md: string, options: Partial<AiTextOptions> = {}) => cleanAiText(md, options).removed.map((r) => [r.kind, r.count, r.examples]);

const ANSWER = `# Trip plan

Two days in **Lisbon**, see [the map](https://example.com/map?utm_source=chatgpt.com&day=1)【3†source】.

- Morning
  - Coffee
  - Tram 28
- Evening

1. Book
2. Pack

| Item | Price |
|:-----|------:|
| Tram | 3 |
| Museum | 12.50 |

\`\`\`sh
echo "[1]  “x”\t🎉"
\`\`\``;

describe("plain text", () => {
  it("has no marks left, keeps lists, lines the table up and leaves code alone", () => {
    expect(plain(ANSWER, { emoji: true, straightQuotes: true })).toBe(
      [
        "Trip plan",
        "",
        "Two days in Lisbon, see the map (https://example.com/map?day=1).",
        "",
        "- Morning",
        "  - Coffee",
        "  - Tram 28",
        "- Evening",
        "",
        "1. Book",
        "2. Pack",
        "",
        "Item    Price",
        "Tram        3",
        "Museum  12.50",
        "",
        'echo "[1]  “x”\t🎉"',
      ].join("\n"),
    );
  });

  it("can hide the addresses and put tabs between cells", () => {
    const text = plain(ANSWER, {}, { links: false, tables: "tabs" });
    expect(text).toContain("see the map.\n");
    expect(text).toContain("Item\tPrice\nTram\t3\nMuseum\t12.50");
  });

  it("shows an address once when the link text already is the address", () => {
    expect(plain("<https://example.com/a> and [example.com](https://www.example.com/) and [Ann](mailto:ann@example.com)")).toBe("https://example.com/a and example.com and Ann (ann@example.com)");
    expect(plain("[**bold** link](https://example.com/x) end")).toBe("bold link (https://example.com/x) end");
  });

  it("never moves the lines of code inside a list", () => {
    expect(plain("1. Run:\n\n   ```\n   a\n     b\n   ```\n\n2. Done")).toBe("1. Run:\n\na\n  b\n\n2. Done");
    expect(plain("- one\n  - two\n    ```\n    x\n      y\n    ```")).toBe("- one\n  - two\nx\n  y");
  });

  it("keeps wide characters lined up, task boxes and the start of a numbered list", () => {
    expect(plain("| a | b |\n|---|---|\n| 東京 | 1 |\n| abcd | 2 |")).toBe("a     b\n東京  1\nabcd  2");
    expect(plain("- [x] done\n- [ ] open")).toBe("- ☑ done\n- ☐ open");
    expect(plain("3. three\n4. four")).toBe("3. three\n4. four");
  });

  it("gives nothing for nothing", () => {
    expect(plain("")).toBe("");
    expect(html("  \n ")).toBe("");
  });
});

describe("rich text", () => {
  it("writes headings, nested lists, links, a ruled table and code", () => {
    const out = html(ANSWER);
    expect(out).toContain("<h1>Trip plan</h1>");
    expect(out).toContain('<strong>Lisbon</strong>, see <a href="https://example.com/map?day=1">the map</a>.');
    expect(out).toContain("<ul><li>Morning<ul><li>Coffee</li><li>Tram 28</li></ul></li><li>Evening</li></ul>");
    expect(out).toContain('<table border="1" cellpadding="6" cellspacing="0"><thead><tr><th align="left">Item</th><th align="right">Price</th></tr></thead>');
    expect(out).toContain("<pre><code>echo &quot;[1]  “x”\t🎉&quot;</code></pre>");
  });

  it("escapes everything that came from the text", () => {
    const out = html('<img src=x onerror=alert(1)> **<b>x</b>** `<script>` [a](javascript:alert(1)) [b](https://example.com/"><script>)');
    expect(out).not.toMatch(/<(img|script|b)[\s>]/);
    expect(out).not.toContain("javascript:");
    expect(out).toContain("<code>&lt;script&gt;</code>");
  });

  it("marks right-to-left paragraphs", () => {
    expect(html("مرحبا Word\n\nHello")).toBe('<p dir="rtl">مرحبا Word</p>\n<p>Hello</p>');
  });

  it("lowers headings to a bold line", () => {
    expect(html("## A *b*\n\ntext", { boldHeadings: true })).toBe("<p><strong>A </strong><strong><em>b</em></strong></p>\n<p>text</p>");
    expect(removed("## A\n\n### B", { boldHeadings: true })).toEqual([["boldHeadings", 2, []]]);
  });
});

describe("citation marks", () => {
  it("removes the known forms and closes the gap", () => {
    expect(plain("One【4†source】. Two [1], three [2][3]. Four [4–6] five.")).toBe("One. Two, three. Four five.");
    expect(plain("A :contentReference[oaicite:0]{index=0} b. C\uE200cite\uE202turn0search1\uE201. D citeturn0search0turn2news1.")).toBe("A b. C. D.");
    expect(plain("[cite_start]Text here [cite: 1, 2].")).toBe("Text here.");
    expect(plain("End[^1].")).toBe("End.");
    expect(removed("One【4†source】 two [1].")).toEqual([["citations", 2, ["【4†source】", "[1]"]]]);
  });

  it("removes links that are only a number, with their brackets, and keeps links with words", () => {
    expect(plain("Fact ([1](https://example.com/a), [2](https://example.com/b)). More [[3]](https://example.com/c) text.", {}, { links: false })).toBe("Fact. More text.");
    expect(plain("As [1] says.\n\n[1]: https://example.com/a")).toBe("As says.");
    expect(html("See [Example](https://example.com/).")).toContain('<a href="https://example.com/">Example</a>');
  });

  it("keeps the numbers of a list of sources, and everything in code", () => {
    expect(plain("- [1] Smith, 2020\n- [2] Jones, 2021")).toBe("- [1] Smith, 2020\n- [2] Jones, 2021");
    expect(plain("Use `a[1]` here")).toBe("Use a[1] here");
    expect(removed("Use `a[1]` here")).toEqual([]);
  });

  it("can be switched off", () => {
    expect(plain("One【4†source】 [1]", { citations: false })).toBe("One【4†source】 [1]");
  });
});

describe("emoji", () => {
  it("go with one space, as one mark each, and are counted", () => {
    expect(plain("## 🚀 Launch\n\nReady 👩🏽‍💻 now ❤️! 1️⃣ First 🇱🇧.", { emoji: true })).toBe("Launch\n\nReady now! 1 First.");
    expect(removed("🚀 a 👨‍👩‍👧 b", { emoji: true })).toEqual([["emoji", 2, ["🚀", "👨‍👩‍👧"]]]);
  });
  it("stay when they are the whole answer in a table cell, and other signs stay everywhere", () => {
    expect(plain("| x | ok |\n|---|---|\n| a 🎉 | ✅ |", { emoji: true })).toBe("x  ok\na  ✅");
    expect(plain("© 2026 A → B ↔ C ™ #1 * 5", { emoji: true })).toBe("© 2026 A → B ↔ C ™ #1 * 5");
  });
  it("leave no empty list item or paragraph behind", () => {
    expect(plain("- 🎉\n- text\n\n🎉🎉\n\nEnd", { emoji: true })).toBe("- text\n\nEnd");
  });
});

describe("the other options", () => {
  it("straighten quotes", () => {
    expect(plain("“It’s” ‘fine’", { straightQuotes: true })).toBe("\"It's\" 'fine'");
    expect(plain("“It’s”")).toBe("“It’s”");
  });
  it("make spaces normal and drop invisible characters, but not the joiner of an emoji", () => {
    expect(plain("a\u00A0b\u200Bc\u202F👨‍👩‍👧")).toBe("a bc 👨‍👩‍👧");
    expect(plain("a\u00A0b", { normalSpaces: false })).toBe("a\u00A0b");
  });
  it("clean tracking tags and leave every other address as it is", () => {
    const md = "<https://example.com/?utm_source=chatgpt.com> [x](https://example.com/A%20b?q=1&gclid=2) [y](https://example.com/?ref=2)";
    expect(plain(md)).toBe("https://example.com/ x (https://example.com/A%20b?q=1) y (https://example.com/?ref=2)");
    expect(html("[y](https://example.com?b=1)")).toContain('href="https://example.com?b=1"');
    expect(removed(md)).toEqual([["cleanLinks", 2, ["example.com"]]]);
  });
});

describe("prefersHtml", () => {
  it("takes Markdown as it is and reads formatted text from the HTML", () => {
    expect(prefersHtml("<h2>Plan</h2><p>a</p>", "## Plan\n\na")).toBe(false);
    expect(prefersHtml("<h2>Plan</h2><ul><li>a</li></ul>", "Plan\na")).toBe(true);
    expect(prefersHtml("<span style='color:red'>a</span>", "a")).toBe(false);
  });
});

it("handles a long answer quickly", () => {
  const start = performance.now();
  const doc = cleanAiText("Some **text** with a mark [1] and 🎉.\n\n".repeat(9_000), { emoji: true });
  aiTextToHtml(doc.blocks);
  aiTextToPlain(doc.blocks);
  expect(performance.now() - start).toBeLessThan(5_000);
});
