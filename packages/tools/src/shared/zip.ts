import { zipSync } from "fflate";
import { crc32 } from "@toolwright/core/crc32";
import { openZipFrame } from "@toolwright/core/zip-frame";
import { readParts } from "./read-into";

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
  const frame = openZipFrame();
  const files = entries.flatMap(({ blob, crc }, i) => [frame.add({ name: names[i] as string, size: blob.size, crc }), blob]);
  return new Blob([...files, frame.end()], { type: "application/zip" });
}

/** The same for results without a checksum. They are read for it one after the other, in parts. */
export async function zipResults(results: readonly { name: string; blob: Blob }[]): Promise<Blob> {
  const entries = [];
  for (const { name, blob } of results) {
    let crc = 0;
    await readParts(blob, (part) => {
      crc = crc32(part, crc);
    });
    entries.push({ name, blob, crc });
  }
  return zipBlobs(entries);
}
