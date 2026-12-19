import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IMAGE_PAIRS, PDF_SIZE_PAIRS } from "@toolwright/tools";
import { GUIDES } from "../src/content/guides";
import { CONVERSION_PAGES, GUIDE_PAGES } from "../src/lib/search-pages";

describe("pages in the search palette", () => {
  it("lists every guide with its real title", () => {
    expect([...GUIDE_PAGES].map((p) => [p.href, p.title]).sort()).toEqual(GUIDES.map((g) => [`/guides/${g.slug}`, g.h1]).sort());
  });

  it("lists every conversion page", () => {
    expect(CONVERSION_PAGES.map((p) => p.href)).toEqual([...IMAGE_PAIRS, ...PDF_SIZE_PAIRS].map((p) => `/convert/${p.slug}`));
  });

  it("keeps the catalogue and the guides out of the code every page loads", () => {
    const read = (file: string) => readFileSync(join(__dirname, "../src", file), "utf8");
    const shell = read("components/command-palette.tsx");
    expect(shell).not.toMatch(/from "@toolwright\/tools"/);
    expect(shell).not.toMatch(/import \{[^}]*\} from "\.\/palette-results"/);
    expect(read("lib/search-pages.ts")).not.toMatch(/from ".*content\/guides"/);
  });
});
