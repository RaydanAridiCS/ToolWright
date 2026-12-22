/**
 * Pure TypeScript logic for QR Code Scanner:
 *  - Payload classification & parsing (URL, Wi-Fi, vCard/MECARD, Email, SMS, Phone, Geo, Text)
 *  - RGBA image preprocessing (contrast stretching, binarization, 90° rotation, region masking)
 * No React, no DOM, no network.
 */

export const QR_SCAN_LIMITS = {
  maxImageBytes: 100 * 1024 * 1024,
  maxDecodeDimension: 2048,
  maxCodesPerImage: 12,
  maxPayloadLength: 16_384,
} as const;

export type QrPayloadKind = "url" | "wifi" | "vcard" | "email" | "sms" | "phone" | "geo" | "text";

export interface UrlQrPayload {
  kind: "url";
  label: "URL";
  raw: string;
  protocol: string;
  host: string;
  port: string;
  pathname: string;
  search: string;
  hash: string;
  /** Slices of `raw` around the domain so the UI can mark the host without altering the URL. */
  prefix: string;
  domain: string;
  suffix: string;
}

export interface WifiQrPayload {
  kind: "wifi";
  label: "Wi-Fi network";
  raw: string;
  ssid: string;
  auth: string;
  password: string;
  hidden: boolean;
}

export interface VCardQrPayload {
  kind: "vcard";
  label: "Contact card";
  raw: string;
  fields: { label: string; value: string }[];
}

export interface EmailQrPayload {
  kind: "email";
  label: "Email";
  raw: string;
  to: string;
  subject: string;
  body: string;
}

export interface SmsQrPayload {
  kind: "sms";
  label: "SMS";
  raw: string;
  to: string;
  message: string;
}

export interface PhoneQrPayload {
  kind: "phone";
  label: "Phone number";
  raw: string;
  number: string;
}

export interface GeoQrPayload {
  kind: "geo";
  label: "Location";
  raw: string;
  latitude: string;
  longitude: string;
  query: string;
}

export interface TextQrPayload {
  kind: "text";
  label: "Plain text";
  raw: string;
  text: string;
}

export type ParsedQrPayload =
  | UrlQrPayload
  | WifiQrPayload
  | VCardQrPayload
  | EmailQrPayload
  | SmsQrPayload
  | PhoneQrPayload
  | GeoQrPayload
  | TextQrPayload;

function unescapeQrField(value: string): string {
  return value.replace(/\\([\\;,:"])/g, "$1");
}

function splitEscaped(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let current = "";
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (escaped) {
      current += `\\${ch}`;
      escaped = false;
    } else if (ch === "\\") {
      escaped = true;
    } else if (ch === delimiter) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (escaped) current += "\\";
  parts.push(current);
  return parts;
}

function parseWifi(raw: string): WifiQrPayload | null {
  if (!/^WIFI:/i.test(raw)) return null;
  const body = raw.slice(5);
  let ssid = "";
  let auth = "";
  let password = "";
  let hidden = false;
  for (const token of splitEscaped(body, ";")) {
    if (!token) continue;
    const colon = token.indexOf(":");
    if (colon < 1) continue;
    const key = token.slice(0, colon).toUpperCase();
    const val = unescapeQrField(token.slice(colon + 1));
    if (key === "S") ssid = val;
    else if (key === "T") auth = val;
    else if (key === "P") password = val;
    else if (key === "H") hidden = val.toLowerCase() === "true" || val === "1";
  }
  if (!ssid && !auth && !password) return null;
  return {
    kind: "wifi",
    label: "Wi-Fi network",
    raw,
    ssid,
    auth: auth || (password ? "WPA" : "Open"),
    password,
    hidden,
  };
}

function parseVCard(raw: string): VCardQrPayload | null {
  const trimmed = raw.trim();
  if (/^BEGIN:VCARD\b/i.test(trimmed)) {
    const lines = trimmed.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const fields: { label: string; value: string }[] = [];
    const labelMap: Record<string, string> = {
      FN: "Name",
      N: "Structured name",
      ORG: "Organization",
      TITLE: "Title",
      TEL: "Phone",
      EMAIL: "Email",
      URL: "Website",
      ADR: "Address",
      NOTE: "Note",
    };
    for (const line of lines) {
      const colon = line.indexOf(":");
      if (colon < 1) continue;
      const propPart = line.slice(0, colon);
      const val = line.slice(colon + 1).trim();
      if (!val) continue;
      const propName = propPart.split(";")[0]!.toUpperCase();
      if (propName === "BEGIN" || propName === "END" || propName === "VERSION") continue;
      const label = labelMap[propName] ?? propName;
      const cleanVal = propName === "ADR" || propName === "N" ? val.split(";").filter(Boolean).join(", ") : val;
      if (cleanVal) fields.push({ label, value: cleanVal });
    }
    if (fields.length === 0) return null;
    return { kind: "vcard", label: "Contact card", raw, fields };
  }

  if (/^MECARD:/i.test(trimmed)) {
    const body = trimmed.slice(7);
    const fields: { label: string; value: string }[] = [];
    const labelMap: Record<string, string> = {
      N: "Name",
      TEL: "Phone",
      EMAIL: "Email",
      URL: "Website",
      ADR: "Address",
      ORG: "Organization",
      NOTE: "Note",
    };
    for (const token of splitEscaped(body, ";")) {
      const colon = token.indexOf(":");
      if (colon < 1) continue;
      const key = token.slice(0, colon).toUpperCase();
      const val = unescapeQrField(token.slice(colon + 1)).trim();
      if (!val) continue;
      fields.push({ label: labelMap[key] ?? key, value: val });
    }
    if (fields.length === 0) return null;
    return { kind: "vcard", label: "Contact card", raw, fields };
  }

  return null;
}

function parseEmail(raw: string): EmailQrPayload | null {
  if (/^mailto:/i.test(raw)) {
    const rest = raw.slice(7);
    const qIdx = rest.indexOf("?");
    const to = decodeURIComponentSafe(qIdx >= 0 ? rest.slice(0, qIdx) : rest);
    const params = qIdx >= 0 ? new URLSearchParams(rest.slice(qIdx + 1)) : new URLSearchParams();
    return {
      kind: "email",
      label: "Email",
      raw,
      to,
      subject: params.get("subject") ?? "",
      body: params.get("body") ?? "",
    };
  }
  if (/^MATMSG:/i.test(raw)) {
    const body = raw.slice(7);
    let to = "";
    let subject = "";
    let msg = "";
    for (const token of splitEscaped(body, ";")) {
      const colon = token.indexOf(":");
      if (colon < 1) continue;
      const key = token.slice(0, colon).toUpperCase();
      const val = unescapeQrField(token.slice(colon + 1));
      if (key === "TO") to = val;
      else if (key === "SUB") subject = val;
      else if (key === "BODY") msg = val;
    }
    if (!to && !subject && !msg) return null;
    return { kind: "email", label: "Email", raw, to, subject, body: msg };
  }
  return null;
}

function parseSms(raw: string): SmsQrPayload | null {
  if (/^smsto:/i.test(raw)) {
    const rest = raw.slice(6);
    const colon = rest.indexOf(":");
    const to = colon >= 0 ? rest.slice(0, colon) : rest;
    const message = colon >= 0 ? rest.slice(colon + 1) : "";
    return { kind: "sms", label: "SMS", raw, to, message };
  }
  if (/^sms:/i.test(raw)) {
    const rest = raw.slice(4);
    const qIdx = rest.indexOf("?");
    const to = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
    const params = qIdx >= 0 ? new URLSearchParams(rest.slice(qIdx + 1)) : new URLSearchParams();
    return { kind: "sms", label: "SMS", raw, to, message: params.get("body") ?? "" };
  }
  return null;
}

function parsePhone(raw: string): PhoneQrPayload | null {
  if (!/^tel:/i.test(raw)) return null;
  const number = raw.slice(4).trim();
  if (!number) return null;
  return { kind: "phone", label: "Phone number", raw, number };
}

function parseGeo(raw: string): GeoQrPayload | null {
  if (!/^geo:/i.test(raw)) return null;
  const rest = raw.slice(4);
  const qIdx = rest.indexOf("?");
  const coords = (qIdx >= 0 ? rest.slice(0, qIdx) : rest).split(",");
  if (coords.length < 2) return null;
  const latitude = coords[0]!.trim();
  const longitude = coords[1]!.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(latitude) || !/^-?\d+(?:\.\d+)?$/.test(longitude)) return null;
  const query = qIdx >= 0 ? (new URLSearchParams(rest.slice(qIdx + 1)).get("q") ?? "") : "";
  return { kind: "geo", label: "Location", raw, latitude, longitude, query };
}

function parseUrl(raw: string): UrlQrPayload | null {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname) return null;
    const schemeEnd = trimmed.indexOf("://") + 3;
    const authorityStart = schemeEnd;
    const domainIdx = trimmed.toLowerCase().indexOf(parsed.hostname.toLowerCase(), authorityStart);
    const prefix = domainIdx >= 0 ? trimmed.slice(0, domainIdx) : `${parsed.protocol}//`;
    const domain = domainIdx >= 0 ? trimmed.slice(domainIdx, domainIdx + parsed.hostname.length) : parsed.hostname;
    const suffix = domainIdx >= 0 ? trimmed.slice(domainIdx + parsed.hostname.length) : `${parsed.port ? `:${parsed.port}` : ""}${parsed.pathname}${parsed.search}${parsed.hash}`;
    return {
      kind: "url",
      label: "URL",
      raw: trimmed,
      protocol: parsed.protocol,
      host: parsed.hostname,
      port: parsed.port,
      pathname: parsed.pathname,
      search: parsed.search,
      hash: parsed.hash,
      prefix,
      domain,
      suffix,
    };
  } catch {
    return null;
  }
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Classifies and parses raw decoded QR text into a structured, safe representation. */
export function parseQrPayload(raw: string): ParsedQrPayload {
  const bounded = raw.length > QR_SCAN_LIMITS.maxPayloadLength ? raw.slice(0, QR_SCAN_LIMITS.maxPayloadLength) : raw;
  const trimmed = bounded.trim();
  if (!trimmed) return { kind: "text", label: "Plain text", raw: bounded, text: bounded };

  return (
    parseUrl(trimmed) ??
    parseWifi(trimmed) ??
    parseVCard(trimmed) ??
    parseEmail(trimmed) ??
    parseSms(trimmed) ??
    parsePhone(trimmed) ??
    parseGeo(trimmed) ?? { kind: "text", label: "Plain text", raw: bounded, text: bounded }
  );
}

/* ----------------------------------------------------------------------------------------------- */
/* Pure RGBA image helpers for low-contrast, rotated and multi-code scanning                       */
/* ----------------------------------------------------------------------------------------------- */

/**
 * Stretches luminance contrast of an RGBA image to full [0, 255] grayscale so faint / low-contrast
 * QR codes become sharply readable.
 */
export function stretchContrastRgba(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const count = width * height;
  if (count <= 0 || rgba.length < count * 4) return new Uint8ClampedArray(rgba);

  const luma = new Uint8Array(count);
  let min = 255;
  let max = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const a = rgba[o + 3] ?? 255;
    // Composite transparent pixels over white paper.
    const r = a < 255 ? Math.round(((rgba[o] ?? 0) * a + 255 * (255 - a)) / 255) : (rgba[o] ?? 0);
    const g = a < 255 ? Math.round(((rgba[o + 1] ?? 0) * a + 255 * (255 - a)) / 255) : (rgba[o + 1] ?? 0);
    const b = a < 255 ? Math.round(((rgba[o + 2] ?? 0) * a + 255 * (255 - a)) / 255) : (rgba[o + 2] ?? 0);
    const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    luma[i] = y;
    if (y < min) min = y;
    if (y > max) max = y;
  }

  const out = new Uint8ClampedArray(count * 4);
  const span = max - min;
  if (span <= 0) {
    out.set(rgba.subarray(0, count * 4));
    return out;
  }
  const scale = 255 / span;
  for (let i = 0; i < count; i++) {
    const v = Math.max(0, Math.min(255, Math.round((luma[i]! - min) * scale)));
    const o = i * 4;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = 255;
  }
  return out;
}

/** Rotates an RGBA image 90 degrees clockwise. */
export function rotateRgba90(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return { data: new Uint8ClampedArray(0), width: 0, height: 0 };
  }
  const out = new Uint8ClampedArray(width * height * 4);
  const newWidth = height;
  const newHeight = width;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const nx = height - 1 - y;
      const ny = x;
      const dst = (ny * newWidth + nx) * 4;
      out[dst] = rgba[src]!;
      out[dst + 1] = rgba[src + 1]!;
      out[dst + 2] = rgba[src + 2]!;
      out[dst + 3] = rgba[src + 3]!;
    }
  }
  return { data: out, width: newWidth, height: newHeight };
}

/** Extracts a rectangular sub-region from an RGBA buffer. */
export function cropRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  w: number,
  h: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  const x0 = Math.max(0, Math.min(width, Math.floor(x)));
  const y0 = Math.max(0, Math.min(height, Math.floor(y)));
  const cw = Math.max(0, Math.min(width - x0, Math.ceil(w)));
  const ch = Math.max(0, Math.min(height - y0, Math.ceil(h)));
  if (cw <= 0 || ch <= 0) return { data: new Uint8ClampedArray(0), width: 0, height: 0 };
  const out = new Uint8ClampedArray(cw * ch * 4);
  for (let row = 0; row < ch; row++) {
    const srcStart = ((y0 + row) * width + x0) * 4;
    out.set(rgba.subarray(srcStart, srcStart + cw * 4), row * cw * 4);
  }
  return { data: out, width: cw, height: ch };
}

/** Paints the bounding box of a detected QR polygon solid white so subsequent passes find other codes. */
export function maskQrRegion(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  points: readonly { x: number; y: number }[],
  padding = 4,
): void {
  if (points.length === 0 || width <= 0 || height <= 0) return;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const x0 = Math.max(0, Math.floor(minX) - padding);
  const y0 = Math.max(0, Math.floor(minY) - padding);
  const x1 = Math.min(width - 1, Math.ceil(maxX) + padding);
  const y1 = Math.min(height - 1, Math.ceil(maxY) + padding);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 255;
      rgba[o + 2] = 255;
      rgba[o + 3] = 255;
    }
  }
}
