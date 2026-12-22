import { describe, expect, it } from "vitest";
import { LEGACY_ENCODINGS, decodeText } from "../src/text-encoding";

describe("decodeText", () => {
  it("reads UTF-8, UTF-16 and Windows-1252", () => {
    expect(decodeText(new TextEncoder().encode("é,ع"))).toEqual({ text: "é,ع", encoding: "UTF-8" });
    expect(decodeText(Uint8Array.from([0xff, 0xfe, 0x61, 0, 0xe9, 0]))).toEqual({ text: "aé", encoding: "UTF-16" });
    expect(decodeText(Uint8Array.from([0x61, 0xe9, 0x80]))).toEqual({ text: "aé€", encoding: "Windows-1252" });
    // Another older encoding can be chosen. It changes nothing for a file that is UTF-8.
    expect(decodeText(Uint8Array.from([0xe3, 0xd1, 0xcd, 0xc8, 0xc7]), "Windows-1256")).toEqual({ text: "مرحبا", encoding: "Windows-1256" });
    expect(decodeText(new TextEncoder().encode("é"), "Windows-1256")).toEqual({ text: "é", encoding: "UTF-8" });
    for (const { value } of LEGACY_ENCODINGS) expect(decodeText(Uint8Array.from([0x61, 0xff, 0x62]), value).encoding).toBe(value);
  });
});
