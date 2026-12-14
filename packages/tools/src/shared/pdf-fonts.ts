import { fontFileName, fontFolder, type FontLoader } from "@toolwright/core/pdf-text";

const files = new Map<string, Promise<Uint8Array>>();

/**
 * Fetches a font file from this site (copied to /fonts/<family>/ by scripts/copy-font-assets.mjs) when a PDF tool
 * needs to print text the standard PDF fonts cannot. Each file is fetched once; the service worker keeps it for offline use.
 */
export const loadPdfFont: FontLoader = (subset, weight) => {
  const path = `/fonts/${fontFolder(subset)}/${fontFileName(subset, weight)}`;
  let file = files.get(path);
  if (!file) {
    file = fetch(path).then(async (response) => {
      if (!response.ok) throw new Error(`Font ${fontFileName(subset, weight)} could not be loaded (${response.status}).`);
      return new Uint8Array(await response.arrayBuffer());
    });
    files.set(path, file);
    file.catch(() => files.delete(path));
  }
  return file;
};
