/**
 * On-demand QR code decoding in the browser.
 * Tries native `BarcodeDetector` when available, and dynamically imports `jsqr` as the
 * JavaScript fallback (and for multi-code, inverted, low-contrast and rotated passes).
 * This is the only file permitted to import `jsqr` (enforced by bundle-isolation.test.ts).
 */
import { checkImagePixels, FILE_LIMITS } from "@toolwright/core/file-limits";
import {
  QR_SCAN_LIMITS,
  cropRgba,
  maskQrRegion,
  parseQrPayload,
  rotateRgba90,
  stretchContrastRgba,
  type ParsedQrPayload,
} from "@toolwright/core/qr-code-scanner";

export interface DecodedQrCode {
  raw: string;
  format: string;
  engine: "BarcodeDetector" | "jsQR";
  parsed: ParsedQrPayload;
}

export interface QrScanOutcome {
  codes: DecodedQrCode[];
  width: number;
  height: number;
}

interface NativeBarcode {
  rawValue?: string;
  format?: string;
}

interface NativeBarcodeDetectorCtor {
  new (options?: { formats?: string[] }): {
    detect(source: ImageBitmapSource): Promise<NativeBarcode[]>;
  };
  getSupportedFormats?: () => Promise<string[]>;
}

/** Runs jsQR on an RGBA buffer across normal, inverted, contrast-stretched and rotated passes. */
export async function decodeQrFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<DecodedQrCode[]> {
  const mod = await import("jsqr");
  const jsQR = mod.default;

  const found: DecodedQrCode[] = [];
  const seen = new Set<string>();

  const add = (raw: string) => {
    const trimmed = raw;
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    found.push({
      raw: trimmed,
      format: "QR Code",
      engine: "jsQR",
      parsed: parseQrPayload(trimmed),
    });
  };

  const scanPass = (source: Uint8ClampedArray, w: number, h: number) => {
    const work = new Uint8ClampedArray(source);
    for (let i = 0; i < QR_SCAN_LIMITS.maxCodesPerImage; i++) {
      const hit = jsQR(work, w, h, { inversionAttempts: "attemptBoth" });
      if (!hit || !hit.data) break;
      add(hit.data);
      const loc = hit.location;
      const pts = [loc.topLeftCorner, loc.topRightCorner, loc.bottomRightCorner, loc.bottomLeftCorner];
      maskQrRegion(work, w, h, pts, 6);
    }
  };

  // Pass 1: original pixels (both normal and inverted polarity)
  scanPass(rgba, width, height);

  // Pass 2: contrast-stretched grayscale (rescues faint / low-contrast QR codes)
  const stretched = stretchContrastRgba(rgba, width, height);
  scanPass(stretched, width, height);

  // Pass 3: overlapping halves & quadrants so multiple QR codes in one image do not confuse finder matching
  if (width >= 64 && height >= 64) {
    const halfW = Math.ceil(width * 0.56);
    const halfH = Math.ceil(height * 0.56);
    const rightX = Math.max(0, width - halfW);
    const bottomY = Math.max(0, height - halfH);
    const tiles =
      width >= height
        ? [
            [0, 0, halfW, height],
            [rightX, 0, halfW, height],
            [0, 0, width, halfH],
            [0, bottomY, width, halfH],
            [0, 0, halfW, halfH],
            [rightX, 0, halfW, halfH],
            [0, bottomY, halfW, halfH],
            [rightX, bottomY, halfW, halfH],
          ]
        : [
            [0, 0, width, halfH],
            [0, bottomY, width, halfH],
            [0, 0, halfW, height],
            [rightX, 0, halfW, height],
            [0, 0, halfW, halfH],
            [rightX, 0, halfW, halfH],
            [0, bottomY, halfW, halfH],
            [rightX, bottomY, halfW, halfH],
          ];
    for (const [tx, ty, tw, th] of tiles) {
      if (found.length >= QR_SCAN_LIMITS.maxCodesPerImage) break;
      const tile = cropRgba(stretched, width, height, tx!, ty!, tw!, th!);
      if (tile.width >= 32 && tile.height >= 32) scanPass(tile.data, tile.width, tile.height);
    }
  }

  // Pass 4: explicit 90°, 180° and 270° rotations if nothing was found yet
  if (found.length === 0) {
    let cur = { data: stretched, width, height };
    for (let r = 0; r < 3 && found.length === 0; r++) {
      cur = rotateRgba90(cur.data, cur.width, cur.height);
      scanPass(cur.data, cur.width, cur.height);
    }
  }

  return found;
}

async function tryNativeBarcodeDetector(canvas: HTMLCanvasElement): Promise<DecodedQrCode[]> {
  const Ctor = (globalThis as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }).BarcodeDetector;
  if (typeof Ctor !== "function") return [];
  try {
    if (typeof Ctor.getSupportedFormats === "function") {
      const supported = await Ctor.getSupportedFormats();
      if (!supported.includes("qr_code")) return [];
    }
    const detector = new Ctor({ formats: ["qr_code"] });
    const hits = await detector.detect(canvas);
    const results: DecodedQrCode[] = [];
    const seen = new Set<string>();
    for (const hit of hits) {
      if (!hit.rawValue || seen.has(hit.rawValue)) continue;
      seen.add(hit.rawValue);
      results.push({
        raw: hit.rawValue,
        format: "QR Code",
        engine: "BarcodeDetector",
        parsed: parseQrPayload(hit.rawValue),
      });
    }
    return results;
  } catch {
    return [];
  }
}

/** Loads an image File/Blob onto an offscreen canvas and decodes all QR codes found in it. */
export async function scanQrImageFile(file: Blob): Promise<QrScanOutcome> {
  if (file.size === 0) throw new Error("The image file is empty.");
  if (file.size > QR_SCAN_LIMITS.maxImageBytes) {
    throw new Error(`This image exceeds the ${Math.round(QR_SCAN_LIMITS.maxImageBytes / (1024 * 1024))} MB limit.`);
  }

  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("This file could not be read as an image."));
      el.src = url;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    checkImagePixels(natW, natH, FILE_LIMITS.qr.maxPixels, FILE_LIMITS.qr.maxDimension);

    const scale = Math.min(1, QR_SCAN_LIMITS.maxDecodeDimension / Math.max(natW, natH));
    const width = Math.max(1, Math.round(natW * scale));
    const height = Math.max(1, Math.round(natH * scale));
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser could not create a 2D canvas.");

    // Paint white background first so transparent PNG/SVG QR codes keep strong contrast.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const nativeHits = await tryNativeBarcodeDetector(canvas);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const jsHits = await decodeQrFromRgba(rgba, width, height);

    const combined: DecodedQrCode[] = [...nativeHits];
    const seen = new Set(nativeHits.map((c) => c.raw));
    for (const hit of jsHits) {
      if (!seen.has(hit.raw)) {
        seen.add(hit.raw);
        combined.push(hit);
      }
    }

    return { codes: combined, width: natW, height: natH };
  } finally {
    canvas.width = canvas.height = 0;
    URL.revokeObjectURL(url);
  }
}
