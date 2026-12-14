#!/usr/bin/env node
/**
 * Copies the font files (WOFF) that PDF tools use for text the standard PDF fonts cannot print into
 * apps/web/public/fonts/<family>/, so they are served from this site (the Content Security Policy forbids fetching them
 * elsewhere). A tool fetches a file only when the text needs it.
 *
 *   noto-sans             Latin, Vietnamese, Cyrillic and Greek (Polish, Russian, Greek…)
 *   ibm-plex-sans-arabic  Arabic (see docs/research/rtl-pdf-text.md for why not Noto Sans Arabic)
 *   noto-sans-hebrew      Hebrew
 *
 * All three are licensed under the SIL Open Font License 1.1; each licence text is copied next to its fonts.
 * The output is generated and git-ignored. Run automatically before `dev` and `build`.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "apps", "web", "package.json"));

// Keep in step with FONT_SUBSETS, RTL_FONT_SUBSETS, fontFolder and fontFileName in packages/core/src/pdf-text.ts.
const FAMILIES = [
  { family: "noto-sans", subsets: ["latin", "latin-ext", "vietnamese", "cyrillic", "cyrillic-ext", "greek", "greek-ext"] },
  { family: "ibm-plex-sans-arabic", subsets: ["arabic"] },
  { family: "noto-sans-hebrew", subsets: ["hebrew"] },
];
const WEIGHTS = [400, 700];

let copied = 0;
for (const { family, subsets } of FAMILIES) {
  const source = dirname(require.resolve(`@fontsource/${family}/package.json`));
  const { version } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
  const target = join(root, "apps", "web", "public", "fonts", family);
  const stamp = join(target, ".version");
  // The stamp names the package version and the list of files, so changing either re-copies.
  const wanted = `${version} ${subsets.join(",")} ${WEIGHTS.join(",")} woff`;
  if (existsSync(stamp) && readFileSync(stamp, "utf8") === wanted) continue;

  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const subset of subsets) {
    for (const weight of WEIGHTS) {
      const name = family === "noto-sans" ? `noto-sans-${subset}-${weight}-normal.woff` : `${family}-${subset}-${weight}-normal.woff`;
      cpSync(join(source, "files", name), join(target, name));
      copied++;
    }
  }
  cpSync(join(source, "LICENSE"), join(target, "LICENSE"));
  writeFileSync(stamp, wanted);
  console.log(`@fontsource/${family} ${version}: ${subsets.length * WEIGHTS.length} font files copied to apps/web/public/fonts/${family}`);
}
if (copied === 0) process.exit(0);
