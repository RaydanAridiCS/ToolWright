// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getGuide, type GuideBlock } from "../src/content/guides";

/** Every row of the upload test guide must come from a saved measurement in docs/research/upload-test/ (task 002). */
const RESEARCH_DIR = path.resolve(import.meta.dirname, "../../../docs/research/upload-test");

const SITE_IDS: Record<string, string> = {
  "Adobe Acrobat online": "adobe",
  "Compressor.io": "compressorio",
  CompressJPEG: "compressjpeg",
  FreeConvert: "freeconvert",
  iLoveIMG: "iloveimg",
  iLovePDF: "ilovepdf",
  "Optimizilla (imagecompressor.com)": "imagecompressor",
  "PDF24 Tools": "pdf24",
  PDF2Go: "pdf2go",
  "PDFgear online": "pdfgear",
  Sejda: "sejda",
  Smallpdf: "smallpdf",
  "Soda PDF online": "sodapdf",
  Squoosh: "squoosh",
  TinyPNG: "tinypng",
  Toolwright: "toolwright",
};
const JOBS: Record<string, string> = { "Compress PDF": "compress-pdf", "Merge PDF": "merge-pdf", "Compress JPG": "compress-jpg" };

interface Measurement {
  date: string;
  uploaded: boolean | null;
  hostsOverFileSize: string[];
}

const guide = getGuide("which-online-tools-upload-your-files");
const table = guide?.sections.flatMap((s) => s.blocks).find((b): b is Extract<GuideBlock, { type: "table" }> => b.type === "table");
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

describe("upload test guide", () => {
  it("has a results table with the expected columns", () => {
    expect(table).toBeDefined();
    expect(table!.head).toEqual(["Service", "Job", "File sent to a server", "Where it went", "Sign-in or payment asked", "Tested"]);
  });

  it("matches every row to its saved measurement: result, destination host and date", () => {
    for (const [service, job, sent, where, , tested] of table!.rows) {
      const label = `${service} / ${job}`;
      const id = SITE_IDS[service];
      const jobId = JOBS[job];
      expect(id, label).toBeDefined();
      expect(jobId, label).toBeDefined();
      const json = path.join(RESEARCH_DIR, `${id}-${jobId}.json`);
      expect(existsSync(json), `${label}: ${json}`).toBe(true);
      expect(existsSync(path.join(RESEARCH_DIR, `${id}-${jobId}.png`)), `${label} image`).toBe(true);
      const m = JSON.parse(readFileSync(json, "utf8")) as Measurement;
      expect(m.uploaded, label).toBe(sent === "Yes");
      expect(shortDate(m.date), label).toBe(tested);
      if (m.uploaded) {
        const named = m.hostsOverFileSize.some((h) => where.includes(h) || where.includes(h.split(".").slice(-3).join(".")));
        expect(named, `${label}: "${where}" names none of ${m.hostsOverFileSize.join(", ")}`).toBe(true);
      } else {
        expect(where, label).toBe("Not sent");
      }
    }
  });

  it("states the counts in the answer that the table holds", () => {
    const others = table!.rows.filter((r) => r[0] !== "Toolwright");
    expect(new Set(others.map((r) => r[0])).size).toBe(15);
    expect(others.length).toBe(25);
    expect(others.filter((r) => r[2] === "Yes").length).toBe(20);
    expect(guide!.answer).toContain("20 of 25 jobs on 15");
    expect(guide!.seoDescription).toContain("25 jobs on 15");
    const pdfCompressors = others.filter((r) => r[1] === "Compress PDF");
    expect(pdfCompressors.length).toBe(9);
    expect(pdfCompressors.every((r) => r[2] === "Yes")).toBe(true);
  });
});
