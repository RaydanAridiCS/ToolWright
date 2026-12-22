// @vitest-environment node
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crc32, hashAll } from "@toolwright/core/hash";
import { buildZipArchive, extractZipEntry, inspectZip } from "@toolwright/core/zip-files";
import { createBlobWriter } from "../src/shared/blob-writer";
import { hashFile } from "../src/shared/hash-job";
import { openImages } from "../src/shared/image";
import { readInto, readParts, readRanges } from "../src/shared/read-into";
import { zipResults } from "../src/shared/zip";
import { buildZip, extractMany, extractOne, inspectArchive } from "../src/shared/zip-archive-job";

const MB = 1024 * 1024;
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(a, b) === 0;
const nothing = () => undefined;
const TEXT = Array.from({ length: 2000 }, (_, i) => `line ${i * 7919}`).join("\n");

/** Bigger than the 8 MB up to which a file is packed in one go, and half of it packs well. */
const BIG = new Uint8Array(9.5 * MB);
BIG.set(randomBytes(5 * MB), 2 * MB);
for (let i = 7 * MB; i < BIG.length; i++) BIG[i] = 65 + ((i * 7) % 23) + (i % 1000 === 0 ? 1 : 0);

describe("a ZIP of results", () => {
  it("holds every result unchanged, with its checksum, and never two of the same name", async () => {
    const zip = await zipResults([
      { name: "a.png", blob: new Blob([BIG]) },
      { name: "a.png", blob: new Blob([TEXT]) },
      { name: "empty.png", blob: new Blob([]) },
    ]);
    const bytes = await bytesOf(zip);
    const { entries } = inspectZip(bytes);
    expect(entries.map(({ safePath }) => safePath)).toEqual(["a.png", "a (2).png", "empty.png"]);
    expect(entries.map(({ crc32 }) => crc32)).toEqual([BIG, new TextEncoder().encode(TEXT), new Uint8Array()].map((data) => crc32(data)));
    expect(same(extractZipEntry(bytes, entries[0]!), BIG)).toBe(true);
    expect(new TextDecoder().decode(extractZipEntry(bytes, entries[1]!))).toBe(TEXT);
  });
});

describe("openImages", () => {
  /** A stand-in for the browser's decoder that counts the pictures that are open. */
  function decoder(pixels: number) {
    const state = { open: 0, most: 0, opened: 0 };
    vi.stubGlobal("createImageBitmap", async (file: Blob) => {
      if ((await file.text()) === "broken") throw new Error("cannot decode");
      state.opened++;
      state.most = Math.max(state.most, ++state.open);
      return { width: pixels / 4000, height: 4000, close: () => void state.open-- };
    });
    return state;
  }
  afterEach(() => vi.unstubAllGlobals());
  const files = (n: number) => Array.from({ length: n }, (_, i) => new File([`picture ${i}`], `${i}.png`));

  it("gives every picture in order and has at most three small ones, or one large one, open", async () => {
    for (const [pixels, most] of [[12_000_000, 3], [20_000_000, 1]] as const) {
      const state = decoder(pixels);
      let seen = 0;
      for await (const image of openImages(files(8))) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect(image.width).toBe(pixels / 4000);
        seen++;
      }
      expect({ ...state, seen }).toEqual({ open: 0, most, opened: 8, seen: 8 });
    }
  });

  it("closes what it opened ahead when the loop stops early", async () => {
    const state = decoder(12_000_000);
    for await (const image of openImages(files(8))) {
      expect(image.height).toBe(4000);
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(state.opened).toBeLessThan(5);
    expect(state.open).toBe(0);
  });
});

describe("reading a file", () => {
  it("gives the same bytes in parts, in ranges and at once", async () => {
    const file = new File([BIG], "big.bin");
    const parts: Uint8Array[] = [];
    await readParts(file, (part) => parts.push(part.slice()));
    expect(same(Buffer.concat(parts), BIG)).toBe(true);
    expect(same(await readInto(file, new Uint8Array(file.size)), BIG)).toBe(true);
    const read = readRanges(file);
    for (const [start, end] of [[0, 10], [5, 20], [4 * MB - 5, 4 * MB + 5], [0, 6 * MB], [BIG.length - 3, BIG.length], [7, 7]] as const) {
      expect(same(await read(start, end), BIG.subarray(start, end)), `${start}-${end}`).toBe(true);
    }
  });

  it("asks the file only once for ranges that follow each other", async () => {
    const file = new File([BIG], "big.bin");
    const slice = vi.spyOn(file, "slice");
    const read = readRanges(file);
    for (let at = 0; at < 4 * MB; at += 64 * 1024) await read(at, at + 64 * 1024);
    expect(slice).toHaveBeenCalledOnce();
  });
});

describe("createBlobWriter", () => {
  it("collects chunks of any size, also when their memory is used again, and joins writers", async () => {
    const all = createBlobWriter(10);
    const one = createBlobWriter(10);
    const memory = new Uint8Array(7);
    const expected: number[] = [];
    for (let i = 0; i < 9; i++) {
      memory.fill(i);
      one.write(memory.subarray(0, i));
      expected.push(...memory.subarray(0, i));
    }
    one.moveTo(all);
    all.append(new Blob([Uint8Array.of(200, 201)]));
    all.write(Uint8Array.of(202));
    const blob = all.finish("application/zip");
    expect(blob.type).toBe("application/zip");
    expect([...(await bytesOf(blob))]).toEqual([...expected, 200, 201, 202]);
    expect(one.finish("").size).toBe(0);
  });
});

describe("ZIP jobs", () => {
  const FILES = [
    { name: "docs/big.bin", data: BIG },
    { name: "docs/big.bin", data: new TextEncoder().encode("the same name twice") },
    { name: "../up.txt", data: new TextEncoder().encode(TEXT) },
    { name: "empty.txt", data: new Uint8Array(0) },
  ];
  const input = FILES.map(({ name, data }) => ({ name, file: new File([data], "x") }));

  it.each([0, 1, 6, 9] as const)("packs and unpacks at level %i, with progress for the parts of a big file", async (level) => {
    const progress: number[] = [];
    const built = await buildZip(input, { level }, (done, total) => {
      expect(total).toBe(built_total);
      progress.push(done);
    });
    expect(built).toMatchObject({ entryCount: 4, totalInputBytes: built_total, outputBytes: built.blob.size });
    expect(progress.filter((done) => done > 0 && done < BIG.length).length).toBeGreaterThan(1);
    expect(progress.at(-1)).toBe(built_total);

    const archive = await bytesOf(built.blob);
    const index = await inspectArchive(new File([built.blob], "a.zip"));
    expect(index).toEqual(inspectZip(archive));
    expect(index.entries.map((e) => e.safePath)).toEqual(["docs/big.bin", "docs/big (2).bin", "up.txt", "empty.txt"]);
    for (const [i, { data }] of FILES.entries()) expect(same(extractZipEntry(archive, index.entries[i]!), data)).toBe(true);
    expect(built.blob.size).toBeLessThanOrEqual(buildZipArchive(FILES, { level }).data.length * 1.01 + 100);
  });
  const built_total = FILES.reduce((sum, f) => sum + f.data.length, 0);

  it("extracts one file with its type, and many into a new ZIP", async () => {
    const { blob } = await buildZip(input, { level: 6 }, nothing);
    const file = new File([blob], "a.zip");
    const { entries } = await inspectArchive(file);
    const text = await extractOne(file, entries[2]!, nothing);
    expect(text.type).toMatch(/^text\/plain/);
    expect(await text.text()).toBe(TEXT);

    const bundle = await extractMany(file, [entries[0]!, entries[2]!], nothing);
    expect(bundle.count).toBe(2);
    const out = await bytesOf(bundle.blob);
    const again = inspectZip(out);
    expect(again.entries.map((e) => e.safePath)).toEqual(["docs/big.bin", "up.txt"]);
    expect(same(extractZipEntry(out, again.entries[0]!), BIG)).toBe(true);
  });

  it("gives nothing when one file of the archive is damaged", async () => {
    const { blob } = await buildZip(input, { level: 0 }, nothing);
    const damaged = await bytesOf(blob);
    damaged[5 * MB]! ^= 1;
    const file = new File([damaged], "a.zip");
    const { entries } = await inspectArchive(file);
    await expect(extractOne(file, entries[0]!, nothing)).rejects.toThrow(/Checksum mismatch/);
    await expect(extractMany(file, entries, nothing)).rejects.toThrow(/Checksum mismatch/);
  });
});

describe("hashFile", () => {
  it("gives the same as hashing the bytes, with progress up to the end", async () => {
    const progress: number[] = [];
    expect(await hashFile(new File([BIG], "big.bin"), (done) => progress.push(done))).toEqual(await hashAll(BIG));
    expect(progress.at(-1)).toBe(1);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress);
    expect(await hashFile(new File([], "empty"), nothing)).toEqual(await hashAll(""));
  });
});
