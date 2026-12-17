import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { identifyFile } from "@toolwright/core/file-type";
import { tools } from "../src";

describe("File Type Checker", () => {
  it("offers tools that exist, under their own names", async () => {
    const files: Record<string, Uint8Array> = {
      "a.mp3": strToU8("ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0000"),
      "a.mp4": strToU8("\u0000\u0000\u0000\u0010ftypisom\u0000\u0000\u0000\u0000"),
      "a.xlsx": zipSync({ "[Content_Types].xml": strToU8("x"), "xl/workbook.xml": strToU8("x") }),
      "a.pptx": zipSync({ "[Content_Types].xml": strToU8("x"), "ppt/presentation.xml": strToU8("x") }),
      "a.enc": strToU8("TWENC\u0001\u0000\u0000"),
      "a.html": strToU8("<!doctype html><p>Hi"),
      "a.xml": strToU8("<?xml version='1.0'?><a/>"),
    };
    for (const [name, bytes] of Object.entries(files)) {
      const { tool } = await identifyFile(name, bytes.length, async (start, length) => bytes.slice(start, start + length));
      expect(tools.find((t) => t.slug === tool?.slug)?.name, name).toBe(tool?.label);
    }
  });
});
