// @vitest-environment node
import { describe, expect, it } from "vitest";
import { qrMatrix } from "@toolwright/core/qr";
import { rotateRgba90 } from "@toolwright/core/qr-code-scanner";
import { decodeQrFromRgba } from "../src/shared/qr-decode";

function renderQrRgba(
  text: string,
  options: { scale?: number; margin?: number; dark?: [number, number, number]; light?: [number, number, number] } = {},
) {
  const { scale = 6, margin = 4, dark = [0, 0, 0], light = [255, 255, 255] } = options;
  const matrix = qrMatrix(text, "M");
  const n = matrix.length;
  const side = (n + margin * 2) * scale;
  const data = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const mx = Math.floor(x / scale) - margin;
      const my = Math.floor(y / scale) - margin;
      const isDark = mx >= 0 && my >= 0 && mx < n && my < n && matrix[my]![mx] === true;
      const [r, g, b] = isDark ? dark : light;
      const o = (y * side + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
  return { data, width: side, height: side };
}

describe("decodeQrFromRgba", () => {
  it("decodes a standard QR code made by qrMatrix", async () => {
    const img = renderQrRgba("https://toolwright.com/tools/qr-code-scanner?src=test");
    const codes = await decodeQrFromRgba(img.data, img.width, img.height);
    expect(codes).toHaveLength(1);
    expect(codes[0]!.raw).toBe("https://toolwright.com/tools/qr-code-scanner?src=test");
    expect(codes[0]!.parsed.kind).toBe("url");
  });

  it("decodes a rotated 90-degree QR code", async () => {
    const img = renderQrRgba("WIFI:T:WPA;S:GuestNet;P:s3cret;;");
    const rotated = rotateRgba90(img.data, img.width, img.height);
    const codes = await decodeQrFromRgba(rotated.data, rotated.width, rotated.height);
    expect(codes).toHaveLength(1);
    expect(codes[0]!.parsed).toMatchObject({ kind: "wifi", ssid: "GuestNet", password: "s3cret" });
  });

  it("decodes an inverted (white on black) QR code", async () => {
    const img = renderQrRgba("Inverted QR payload", { dark: [255, 255, 255], light: [0, 0, 0] });
    const codes = await decodeQrFromRgba(img.data, img.width, img.height);
    expect(codes).toHaveLength(1);
    expect(codes[0]!.raw).toBe("Inverted QR payload");
  });

  it("decodes a low-contrast QR code via contrast stretching", async () => {
    const img = renderQrRgba("https://example.org/low-contrast", {
      dark: [185, 185, 185],
      light: [215, 215, 215],
    });
    const codes = await decodeQrFromRgba(img.data, img.width, img.height);
    expect(codes).toHaveLength(1);
    expect(codes[0]!.raw).toBe("https://example.org/low-contrast");
  });

  it("finds multiple QR codes side by side in one image", async () => {
    const left = renderQrRgba("https://example.com/first", { scale: 5, margin: 4 });
    const right = renderQrRgba("https://example.com/second", { scale: 5, margin: 4 });
    const gap = 30;
    const width = left.width + gap + right.width;
    const height = Math.max(left.height, right.height);
    const combined = new Uint8ClampedArray(width * height * 4);
    combined.fill(255);

    const blit = (src: { data: Uint8ClampedArray; width: number; height: number }, offsetX: number) => {
      for (let y = 0; y < src.height; y++) {
        for (let x = 0; x < src.width; x++) {
          const s = (y * src.width + x) * 4;
          const d = (y * width + (x + offsetX)) * 4;
          combined[d] = src.data[s]!;
          combined[d + 1] = src.data[s + 1]!;
          combined[d + 2] = src.data[s + 2]!;
          combined[d + 3] = 255;
        }
      }
    };
    blit(left, 0);
    blit(right, left.width + gap);

    const codes = await decodeQrFromRgba(combined, width, height);
    expect(codes.map((c) => c.raw).sort()).toEqual([
      "https://example.com/first",
      "https://example.com/second",
    ]);
  });
});
