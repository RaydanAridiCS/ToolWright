import { zipSync } from "fflate";
import { storedZipFrame } from "@toolwright/core/zip-stored";

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** The names for a ZIP: duplicates get " (2)", " (3)"… appended. */
function uniqueNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((given) => {
    let name = given;
    for (let i = 2; used.has(name); i++) {
      const dot = given.lastIndexOf(".");
      name = dot > 0 ? `${given.slice(0, dot)} (${i})${given.slice(dot)}` : `${given} (${i})`;
    }
    used.add(name);
    return name;
  });
}

/** Create a ZIP archive in memory. Duplicate names get " (2)", " (3)"… appended. */
export function createZip(entries: ZipEntry[]): Uint8Array {
  const names = uniqueNames(entries.map((entry) => entry.name));
  // Already-compressed formats (JPEG, PNG, PDF…) gain nothing from deflate, so store them.
  return zipSync(Object.fromEntries(entries.map((entry, i) => [names[i] as string, entry.data])), { level: 0 });
}

/** A ZIP around files that are already `Blob`s, with their checksums. None of them is loaded or copied. */
export function zipBlobs(entries: readonly { name: string; blob: Blob; crc: number }[]): Blob {
  const names = uniqueNames(entries.map((entry) => entry.name));
  const { headers, end } = storedZipFrame(entries.map(({ blob, crc }, i) => ({ name: names[i] as string, size: blob.size, crc })));
  return new Blob([...entries.flatMap(({ blob }, i) => [headers[i] as Uint8Array<ArrayBuffer>, blob]), end], { type: "application/zip" });
}
