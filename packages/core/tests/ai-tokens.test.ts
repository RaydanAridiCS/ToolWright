import { describe, expect, it } from "vitest";
import { contextShare, CONTEXT_SIZES, formatContextSize, tokenChange } from "../src/ai-tokens";

describe("AI token helpers", () => {
  it("reports savings and growth honestly", () => {
    expect(tokenChange(1000, 200)).toEqual({ saved: 800, percent: 80 });
    expect(tokenChange(1000, 1050)).toEqual({ saved: -50, percent: -5 });
    expect(tokenChange(0, 10)).toEqual({ saved: -10, percent: 0 });
  });

  it("works out how much of a context window a text fills", () => {
    expect(contextShare(64_000, 128_000)).toBe(50);
    expect(contextShare(1, 8_000)).toBe(0);
    expect(contextShare(300_000, 200_000)).toBe(150);
    expect(() => contextShare(10, 0)).toThrow(/more than zero/);
  });

  it("labels context sizes in K and M", () => {
    expect(CONTEXT_SIZES.map(formatContextSize)).toEqual(["8K", "32K", "128K", "200K", "1M"]);
  });
});
