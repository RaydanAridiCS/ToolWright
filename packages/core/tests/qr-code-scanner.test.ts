import { describe, expect, it } from "vitest";
import {
  QR_SCAN_LIMITS,
  maskQrRegion,
  parseQrPayload,
  rotateRgba90,
  stretchContrastRgba,
} from "../src/qr-code-scanner";

describe("parseQrPayload", () => {
  it("parses HTTPS URLs and isolates the domain cleanly", () => {
    const parsed = parseQrPayload("https://sub.example.com:8443/path/to?a=1#frag");
    expect(parsed.kind).toBe("url");
    if (parsed.kind === "url") {
      expect(parsed.host).toBe("sub.example.com");
      expect(parsed.port).toBe("8443");
      expect(parsed.pathname).toBe("/path/to");
      expect(parsed.search).toBe("?a=1");
      expect(parsed.hash).toBe("#frag");
      expect(`${parsed.prefix}${parsed.domain}${parsed.suffix}`).toBe(parsed.raw);
      expect(parsed.domain).toBe("sub.example.com");
    }
  });

  it("parses Wi-Fi payloads including escaped punctuation", () => {
    const parsed = parseQrPayload("WIFI:T:WPA;S:Coffee\\;Shop;P:p\\:ss\\\\word;H:true;;");
    expect(parsed).toEqual({
      kind: "wifi",
      label: "Wi-Fi network",
      raw: "WIFI:T:WPA;S:Coffee\\;Shop;P:p\\:ss\\\\word;H:true;;",
      ssid: "Coffee;Shop",
      auth: "WPA",
      password: "p:ss\\word",
      hidden: true,
    });
  });

  it("parses vCard and MECARD contact cards", () => {
    const vcard = parseQrPayload("BEGIN:VCARD\nVERSION:3.0\nFN:Ada Lovelace\nORG:Analytical Engine\nEMAIL:ada@example.com\nTEL:+44123456\nEND:VCARD");
    expect(vcard.kind).toBe("vcard");
    if (vcard.kind === "vcard") {
      expect(vcard.fields).toEqual([
        { label: "Name", value: "Ada Lovelace" },
        { label: "Organization", value: "Analytical Engine" },
        { label: "Email", value: "ada@example.com" },
        { label: "Phone", value: "+44123456" },
      ]);
    }

    const mecard = parseQrPayload("MECARD:N:Grace Hopper;EMAIL:grace@example.com;;");
    expect(mecard.kind).toBe("vcard");
    if (mecard.kind === "vcard") {
      expect(mecard.fields).toEqual([
        { label: "Name", value: "Grace Hopper" },
        { label: "Email", value: "grace@example.com" },
      ]);
    }
  });

  it("parses email, SMS, phone and geo payloads", () => {
    expect(parseQrPayload("mailto:hi@example.com?subject=Hello&body=World")).toMatchObject({
      kind: "email",
      to: "hi@example.com",
      subject: "Hello",
      body: "World",
    });
    expect(parseQrPayload("SMSTO:+15551234:Meet at noon")).toMatchObject({
      kind: "sms",
      to: "+15551234",
      message: "Meet at noon",
    });
    expect(parseQrPayload("tel:+1-555-0100")).toMatchObject({
      kind: "phone",
      number: "+1-555-0100",
    });
    expect(parseQrPayload("geo:51.5074,-0.1278?q=London")).toMatchObject({
      kind: "geo",
      latitude: "51.5074",
      longitude: "-0.1278",
      query: "London",
    });
  });

  it("falls back to plain text for arbitrary, empty, javascript: and oversized payloads", () => {
    expect(parseQrPayload("Hello world")).toMatchObject({ kind: "text", text: "Hello world" });
    expect(parseQrPayload("")).toMatchObject({ kind: "text", text: "" });
    expect(parseQrPayload("javascript:alert(1)")).toMatchObject({ kind: "text", text: "javascript:alert(1)" });
    const huge = "x".repeat(QR_SCAN_LIMITS.maxPayloadLength + 500);
    const parsed = parseQrPayload(huge);
    expect(parsed.raw.length).toBe(QR_SCAN_LIMITS.maxPayloadLength);
  });
});

describe("RGBA helpers", () => {
  it("stretches a low-contrast gray image to full black and white", () => {
    // 2x1 image with gray(180) and gray(210)
    const input = new Uint8ClampedArray([180, 180, 180, 255, 210, 210, 210, 255]);
    const stretched = stretchContrastRgba(input, 2, 1);
    expect(Array.from(stretched)).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  });

  it("rotates a 2x3 RGBA buffer 90 degrees clockwise to 3x2", () => {
    // Pixels labelled by R channel: [1,2 / 3,4 / 5,6]
    const input = new Uint8ClampedArray([
      1, 0, 0, 255, 2, 0, 0, 255,
      3, 0, 0, 255, 4, 0, 0, 255,
      5, 0, 0, 255, 6, 0, 0, 255,
    ]);
    const rotated = rotateRgba90(input, 2, 3);
    expect(rotated.width).toBe(3);
    expect(rotated.height).toBe(2);
    const reds = Array.from({ length: 6 }, (_, i) => rotated.data[i * 4]);
    expect(reds).toEqual([5, 3, 1, 6, 4, 2]);
  });

  it("masks a detected region to solid white", () => {
    const rgba = new Uint8ClampedArray(4 * 4 * 4);
    rgba.fill(0);
    maskQrRegion(rgba, 4, 4, [{ x: 1, y: 1 }, { x: 2, y: 2 }], 0);
    // Pixel (1,1) -> white, pixel (0,0) -> still black
    expect(rgba[(1 * 4 + 1) * 4]).toBe(255);
    expect(rgba[0]).toBe(0);
  });
});
