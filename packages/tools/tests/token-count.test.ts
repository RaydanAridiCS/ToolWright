// @vitest-environment node
import { describe, expect, it } from "vitest";
import { countO200kTokens } from "../src/shared/token-count";

describe("o200k token counting", () => {
  it("counts nothing for empty text and a few tokens for a short sentence", () => {
    expect(countO200kTokens("")).toBe(0);
    expect(countO200kTokens("hello world")).toBe(2);
  });

  it("treats special-token text in a pasted document as ordinary text instead of throwing", () => {
    expect(countO200kTokens("before <|endoftext|> after")).toBeGreaterThan(3);
  });

  it("counts Markdown as fewer tokens than the same content as HTML", () => {
    const html = '<table class="data"><thead><tr><th style="text-align:left">Plan</th><th>Price</th></tr></thead><tbody><tr><td>Free</td><td>$0</td></tr><tr><td>Team</td><td>$12</td></tr></tbody></table>';
    const markdown = "| Plan | Price |\n| --- | --- |\n| Free | $0 |\n| Team | $12 |";
    expect(countO200kTokens(markdown)).toBeLessThan(countO200kTokens(html));
  });
});
