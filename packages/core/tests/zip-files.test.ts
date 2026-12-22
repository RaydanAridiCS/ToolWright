import { describe, expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { zipSync } from "fflate";
import {
  ZIP_LIMITS,
  ZipError,
  buildZipArchive,
  classifyZipPreview,
  crc32,
  extractZipEntry,
  extractZipEntryFrom,
  inspectZip,
  inspectZipFrom,
  packWhole,
  planZip,
  sanitizeZipPath,
  zipPacker,
  type ReadRange,
} from "../src/zip-files";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Bytes that hardly compress. */
function noise(length: number, seed = 1): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0, x = seed; i < length; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    out[i] = x >>> 8;
  }
  return out;
}

/** Made-up words and numbers, which compress about as well as real text. */
function prose(words: number): Uint8Array {
  const list = "north river table lamp seven green paper stone window market ledger drawer copper garden signal".split(" ");
  const random = noise(words * 2, 9);
  return encoder.encode(Array.from({ length: words }, (_, i) => (random[i]! % 8 ? list[random[i + words]! % list.length] : String(random[i]! * 37))).join(" "));
}

/** The archive as a page has it: a file that is read in ranges. Counts what was read. */
function onDisk(archive: Uint8Array): { read: ReadRange; bytes: () => number; largest: () => number } {
  let bytes = 0;
  let largest = 0;
  return {
    read: async (start, end) => {
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeLessThanOrEqual(archive.length);
      bytes += end - start;
      largest = Math.max(largest, end - start);
      return archive.slice(start, end);
    },
    bytes: () => bytes,
    largest: () => largest,
  };
}

describe("sanitizeZipPath", () => {
  it("neutralizes path traversal, absolute paths, drive letters and control chars", () => {
    expect(sanitizeZipPath("../../etc/passwd")).toEqual({
      safePath: "etc/passwd",
      downloadName: "passwd",
      hadTraversal: true,
    });
    expect(sanitizeZipPath("/var/log/auth.log")).toEqual({
      safePath: "var/log/auth.log",
      downloadName: "auth.log",
      hadTraversal: true,
    });
    expect(sanitizeZipPath("C:\\Windows\\System32\\cmd.exe")).toEqual({
      safePath: "Windows/System32/cmd.exe",
      downloadName: "cmd.exe",
      hadTraversal: true,
    });
    expect(sanitizeZipPath("safe/nested/report.txt")).toEqual({
      safePath: "safe/nested/report.txt",
      downloadName: "report.txt",
      hadTraversal: false,
    });
    expect(sanitizeZipPath("bad\x00name\x1f.txt")).toEqual({
      safePath: "badname.txt",
      downloadName: "badname.txt",
      hadTraversal: true,
    });
    expect(sanitizeZipPath("../../../")).toEqual({
      safePath: "unnamed-entry",
      downloadName: "unnamed-entry",
      hadTraversal: true,
    });
  });
});

describe("buildZipArchive, inspectZip and extractZipEntry", () => {
  it("round-trips files across compression levels and compares bytes", () => {
    const text = encoder.encode("Hello Toolwright! ".repeat(200));
    const bin = Uint8Array.from([0, 1, 2, 255, 128, 64, 32, 16]);
    const built = buildZipArchive(
      [
        { name: "docs/readme.txt", data: text },
        { name: "data.bin", data: bin },
      ],
      { level: 6 },
    );

    expect(built.entryCount).toBe(2);
    expect(built.outputBytes).toBeLessThan(built.totalInputBytes);

    const index = inspectZip(built.data);
    expect(index.fileCount).toBe(2);
    expect(index.encryptedCount).toBe(0);
    expect(index.refusedCount).toBe(0);
    expect(index.traversalCount).toBe(0);

    const readmeEntry = index.entries.find((e) => e.safePath === "docs/readme.txt")!;
    const binEntry = index.entries.find((e) => e.safePath === "data.bin")!;
    expect(decoder.decode(extractZipEntry(built.data, readmeEntry))).toBe(decoder.decode(text));
    expect(Array.from(extractZipEntry(built.data, binEntry))).toEqual(Array.from(bin));
  });

  it("supports a 500-file archive: opens from central directory and extracts accurately", () => {
    const inputs = Array.from({ length: 500 }, (_, i) => ({
      name: `folder-${Math.floor(i / 50)}/item-${String(i).padStart(3, "0")}.txt`,
      data: encoder.encode(`File payload number ${i} with unique content ${i * 17}`),
    }));
    const built = buildZipArchive(inputs, { level: 1 });
    const index = inspectZip(built.data);

    expect(index.fileCount).toBe(500);
    expect(index.refusedCount).toBe(0);

    // Spot-check first, middle and last entries on demand.
    for (const idx of [0, 249, 499]) {
      const entry = index.entries[idx]!;
      const bytes = extractZipEntry(built.data, entry);
      expect(decoder.decode(bytes)).toBe(`File payload number ${idx} with unique content ${idx * 17}`);
    }
  });

  it("refuses a crafted over-ratio zip bomb with a clear message", () => {
    // 256 KB of zeros compresses to ~300 bytes (> 800x ratio), far over the 100x safety cap.
    const zeros = new Uint8Array(256 * 1024);
    const bomb = zipSync({ "bomb.bin": zeros }, { level: 9 });

    const index = inspectZip(bomb);
    expect(index.fileCount).toBe(1);
    expect(index.refusedCount).toBe(1);
    const entry = index.entries[0]!;
    expect(entry.compressionRatio).toBeGreaterThan(ZIP_LIMITS.maxCompressionRatio);
    expect(entry.refusedReason).toMatch(/safety limit|zip bomb/i);
    expect(() => extractZipEntry(bomb, entry)).toThrow(/safety limit|zip bomb/i);
  });

  it("stops a lying-header zip bomb while streaming inflation", () => {
    const zeros = new Uint8Array(256 * 1024);
    const bomb = zipSync({ "sneaky.bin": zeros }, { level: 9 });
    // Tamper with the central directory uncompressedSize to claim only 100 bytes.
    const view = new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength);
    let cdPos = -1;
    for (let i = 0; i <= bomb.length - 4; i++) {
      if (view.getUint32(i, true) === 0x02014b50) {
        cdPos = i;
        break;
      }
    }
    expect(cdPos).toBeGreaterThan(0);
    view.setUint32(cdPos + 24, 100, true);

    const index = inspectZip(bomb);
    expect(index.entries[0]!.refusedReason).toBeNull();
    expect(() => extractZipEntry(bomb, index.entries[0]!)).toThrow(/zip bomb|ratio/i);
  });

  it("stops early on a lying-header entry before inflating the full payload into memory", () => {
    // 4 MB moderately compressible payload (~50 KB compressed, ~80x ratio, below 100x ratio cap).
    const payload = new Uint8Array(4 * 1024 * 1024);
    for (let i = 0; i < payload.length; i++) {
      payload[i] = (i * 31 + (i >> 8)) & 0x7f;
    }
    const archive = zipSync({ "lying.bin": payload }, { level: 6 });

    // Tamper the Central Directory uncompressed size to claim only 100 bytes.
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    let cdPos = -1;
    for (let i = 0; i <= archive.length - 4; i++) {
      if (view.getUint32(i, true) === 0x02014b50) {
        cdPos = i;
        break;
      }
    }
    expect(cdPos).toBeGreaterThan(0);
    view.setUint32(cdPos + 24, 100, true);

    const limit = 256 * 1024;
    const index = inspectZip(archive, { maxEntryBytes: limit });
    expect(index.entries[0]!.refusedReason).toBeNull();

    let maxBytesReceived = 0;
    expect(() =>
      extractZipEntry(archive, index.entries[0]!, {
        maxEntryBytes: limit,
        onInflateProgress: (bytes) => {
          if (bytes > maxBytesReceived) maxBytesReceived = bytes;
        },
      }),
    ).toThrow(/expanded beyond/i);

    // Must have stopped close to the 256 KB limit, nowhere near the full 4 MB payload.
    expect(maxBytesReceived).toBeGreaterThan(limit);
    expect(maxBytesReceived).toBeLessThan(limit * 2);

    // Also prove early stopping on a 16 MB zero-bomb hitting the 100x ratio cap.
    const zeros = new Uint8Array(16 * 1024 * 1024);
    const ratioBomb = zipSync({ "zeros.bin": zeros }, { level: 9 });
    const zView = new DataView(ratioBomb.buffer, ratioBomb.byteOffset, ratioBomb.byteLength);
    let zCdPos = -1;
    for (let i = 0; i <= ratioBomb.length - 4; i++) {
      if (zView.getUint32(i, true) === 0x02014b50) {
        zCdPos = i;
        break;
      }
    }
    expect(zCdPos).toBeGreaterThan(0);
    zView.setUint32(zCdPos + 24, 100, true);

    const zIndex = inspectZip(ratioBomb);
    expect(zIndex.entries[0]!.refusedReason).toBeNull();
    let bombBytesReceived = 0;
    expect(() =>
      extractZipEntry(ratioBomb, zIndex.entries[0]!, {
        onInflateProgress: (bytes) => {
          if (bytes > bombBytesReceived) bombBytesReceived = bytes;
        },
      }),
    ).toThrow(/compression ratio|zip bomb/i);
    // 16 MB of zeros compresses to ~16 KB -> 100x cap is ~1.6 MB; must stop well before 16 MB.
    expect(bombBytesReceived).toBeLessThan(4 * 1024 * 1024);
  });

  it("neutralizes path traversal entry names in crafted archives", () => {
    const malicious = zipSync({ "../../evil.txt": encoder.encode("payload") }, { level: 6 });
    const index = inspectZip(malicious);
    expect(index.traversalCount).toBe(1);
    expect(index.entries[0]!.rawName).toBe("../../evil.txt");
    expect(index.entries[0]!.safePath).toBe("evil.txt");
    expect(index.entries[0]!.downloadName).toBe("evil.txt");
    expect(index.entries[0]!.hadTraversal).toBe(true);
    expect(decoder.decode(extractZipEntry(malicious, index.entries[0]!))).toBe("payload");
  });

  it("detects password-protected entries and refuses them plainly", () => {
    const archive = zipSync({ "secret.txt": encoder.encode("classified") }, { level: 0 });
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    // Set general-purpose bit 0 (encrypted) in the central directory header.
    for (let i = 0; i <= archive.length - 4; i++) {
      if (view.getUint32(i, true) === 0x02014b50) {
        view.setUint16(i + 8, view.getUint16(i + 8, true) | 0x0001, true);
        break;
      }
    }
    const index = inspectZip(archive);
    expect(index.encryptedCount).toBe(1);
    expect(index.refusedCount).toBe(1);
    expect(index.entries[0]!.encrypted).toBe(true);
    expect(index.entries[0]!.refusedReason).toMatch(/Password-protected/i);
    expect(() => extractZipEntry(archive, index.entries[0]!)).toThrow(/Password-protected/i);
  });

  it("rejects empty, corrupt, oversized inputs and invalid options", () => {
    expect(() => inspectZip(new Uint8Array())).toThrow(ZipError);
    expect(() => inspectZip(encoder.encode("short"))).toThrow(/too short/);
    expect(() => inspectZip(encoder.encode("this is definitely not a zip archive at all"))).toThrow(/not a valid ZIP/);
    expect(() => inspectZip(new Uint8Array(100), { maxArchiveBytes: 50 })).toThrow(/limit/);
    expect(() => buildZipArchive([])).toThrow(/Add at least one file/);
    expect(() =>
      buildZipArchive([{ name: "a.txt", data: encoder.encode("hi") }], { level: 5 as 6 }),
    ).toThrow(/Compression level/);
    expect(() =>
      buildZipArchive([{ name: "big.bin", data: new Uint8Array(200) }], { maxTotalInputBytes: 100 }),
    ).toThrow(/limit/);
  });

  it("deduplicates duplicate entry names when building an archive", () => {
    const built = buildZipArchive([
      { name: "note.txt", data: encoder.encode("one") },
      { name: "note.txt", data: encoder.encode("two") },
    ]);
    expect(built.names).toEqual(["note.txt", "note (2).txt"]);
  });

  it("detects CRC-32 corruption when extracting an entry", () => {
    const archive = zipSync({ "check.txt": encoder.encode("original bytes") }, { level: 0 });
    const index = inspectZip(archive);
    // Flip a byte inside the stored payload.
    const pos = index.entries[0]!.localHeaderOffset + 30 + "check.txt".length;
    archive[pos] = archive[pos]! ^ 0xff;
    expect(() => extractZipEntry(archive, index.entries[0]!)).toThrow(/Checksum mismatch/);
  });

  it("reads an archive in ranges with the same result, and only as much of it as it needs", async () => {
    const big = noise(9 * 1024 * 1024);
    const text = prose(300_000);
    const files = [
      { name: "stored/big.bin", data: big },
      { name: "text.txt", data: text },
      { name: "empty.txt", data: new Uint8Array(0) },
      { name: "ملف.txt", data: encoder.encode("hello") },
    ];
    for (const level of [0, 6] as const) {
      const { data } = buildZipArchive(files, { level });
      const disk = onDisk(data);
      const index = await inspectZipFrom(disk.read, data.length);
      expect(index).toEqual(inspectZip(data));
      expect(disk.bytes()).toBeLessThan(70_000);
      for (const [i, file] of files.entries()) {
        const chunks: Uint8Array[] = [];
        const { size, crc } = await extractZipEntryFrom(disk.read, data.length, index.entries[i]!, (chunk) => chunks.push(chunk.slice()));
        expect(Buffer.compare(Buffer.concat(chunks), file.data), file.name).toBe(0);
        expect(Buffer.compare(extractZipEntry(data, index.entries[i]!), file.data), file.name).toBe(0);
        expect([size, crc]).toEqual([file.data.length, crc32(file.data)]);
      }
      expect(disk.largest()).toBeLessThanOrEqual(4 * 1024 * 1024);
    }
  });

  it("says so when an archive changes or gets shorter while it is read", async () => {
    const { data } = buildZipArchive([{ name: "a.bin", data: noise(50_000) }], { level: 0 });
    const index = inspectZip(data);
    const cut: ReadRange = async (start, end) => data.slice(start, Math.min(end, 20_000));
    await expect(inspectZipFrom(cut, data.length)).rejects.toThrow("could not be read to its end");
    await expect(extractZipEntryFrom(cut, data.length, index.entries[0]!, () => undefined)).rejects.toThrow("could not be read to its end");
    const changed: ReadRange = async (start, end) => data.slice(start, end).map((byte, i) => (start + i === 30_000 ? byte ^ 1 : byte));
    await expect(extractZipEntryFrom(changed, data.length, index.entries[0]!, () => undefined)).rejects.toThrow(/Checksum mismatch/);
  });

  it("stops a zip bomb that is read from a file just as early", async () => {
    const bomb = zipSync({ "zeros.bin": new Uint8Array(16 * 1024 * 1024) }, { level: 9 });
    const view = new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength);
    const directory = Buffer.from(bomb).indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    view.setUint32(directory + 24, 100, true); // says that it is 100 bytes long
    const disk = onDisk(bomb);
    const entry = (await inspectZipFrom(disk.read, bomb.length)).entries[0]!;
    let written = 0;
    await expect(extractZipEntryFrom(disk.read, bomb.length, entry, (chunk) => (written += chunk.length))).rejects.toThrow(/zip bomb/);
    expect(written).toBeLessThan(4 * 1024 * 1024);
  });

  it("packs a file in parts to something every reader opens, at every level", () => {
    const text = prose(300_000);
    for (const [data, level] of [[text, 0], [text, 1], [text, 6], [text, 9], [noise(700_000), 6], [new Uint8Array(0), 6]] as const) {
      const chunks: Uint8Array[] = [];
      const packer = zipPacker(level, (chunk) => chunks.push(chunk.slice()));
      for (let at = 0; at < data.length; at += 250_001) packer.push(data.subarray(at, at + 250_001));
      const info = packer.end();
      const packed = Buffer.concat(chunks);
      expect(info).toEqual({ method: level ? 8 : 0, size: data.length, packedSize: packed.length, crc: crc32(data) });
      expect(Buffer.compare(level ? inflateRawSync(packed) : packed, data)).toBe(0);
      const { packed: whole, ...wholeInfo } = packWhole(data, level);
      expect({ ...wholeInfo, packedSize: 0 }).toEqual({ ...info, packedSize: 0 });
      expect(Buffer.compare(level ? inflateRawSync(whole) : whole, data)).toBe(0);
      // Parts may cost a little, never much.
      expect(packed.length).toBeLessThanOrEqual(whole.length * 1.02 + 50);
    }
  });

  it("plans an archive: safe names of their own, and its limits", () => {
    expect(planZip([{ name: "../a.txt", size: 1 }, { name: "a.txt", size: 2 }]).names).toEqual(["a.txt", "a (2).txt"]);
    expect(planZip([{ name: "a", size: ZIP_LIMITS.maxArchiveBytes }])).toMatchObject({ level: 6, totalInputBytes: 500 * 1024 * 1024 });
    expect(() => planZip([{ name: "a", size: ZIP_LIMITS.maxArchiveBytes }, { name: "b", size: 1 }])).toThrow("exceeds the 500 MB browser limit");
    expect(() => planZip(Array.from({ length: 10_001 }, (_, i) => ({ name: String(i), size: 0 })))).toThrow("Up to 10,000 files");
  });

  it("classifies HTML and SVG as text previews and raster formats as image previews", () => {
    expect(classifyZipPreview("index.html", 500).kind).toBe("text");
    expect(classifyZipPreview("icon.svg", 500).kind).toBe("text");
    expect(classifyZipPreview("photo.png", 5000)).toEqual({ kind: "image", mime: "image/png" });
    expect(classifyZipPreview("huge.txt", ZIP_LIMITS.maxTextPreviewBytes + 1).kind).toBe("none");
    expect(classifyZipPreview("archive.bin", 100).kind).toBe("none");
  });
});
