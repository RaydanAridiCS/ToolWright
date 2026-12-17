/**
 * Finding Content Credentials (C2PA) in an image. They are one block of JUMBF boxes, the "manifest store", and the
 * C2PA technical specification 2.4 (https://spec.c2pa.org, appendix A.3, read 2026-12-17) says where it sits:
 *   A.3.1  JPEG: in one or more consecutive APP11 segments, cut up as JPEG XT boxes
 *   A.3.2  PNG: in a chunk of type "caBX"
 *   A.3.7  WebP and other RIFF files: in a chunk with the identifier "C2PA"
 * The second half of this file reads what the block says. Nothing here checks the signature inside it.
 */

import { decodeCbor } from "./cbor";

/** How the block is named in the list of what was found in a file. */
export const CONTENT_CREDENTIALS = "Content Credentials (origin and edit history)";

export const PNG_C2PA_CHUNK = "caBX";
export const WEBP_C2PA_CHUNK = "C2PA";

/** JUMBF type of a manifest store: 63327061-0011-0010-8000-00AA00389B71 (specification 2.4, section 11.1.4.2). */
const STORE_TYPE = [0x63, 0x32, 0x70, 0x61, 0x00, 0x11, 0x00, 0x10, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71];

const tag = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));

/** True when the bytes start with a JUMBF superbox whose description says it is a C2PA manifest store. */
export function isManifestStore(box: Uint8Array): boolean {
  // 4 bytes length, "jumb", 4 bytes length, "jumd", 16 bytes type.
  if (box.length < 32 || tag(box, 4) !== "jumb" || tag(box, 12) !== "jumd") return false;
  return STORE_TYPE.every((byte, i) => box[16 + i] === byte);
}

export interface JpegBoxPart {
  /** Parts of one box share this number. */
  instance: number;
  sequence: number;
  /** The box from its length field on. Every part repeats the 8 bytes of length and type. */
  box: Uint8Array;
}

/** Reads the payload of an APP11 segment as part of a JPEG XT box, or null when it is something else. */
export function readJpegBoxPart(payload: Uint8Array): JpegBoxPart | null {
  if (payload.length < 16 || payload[0] !== 0x4a || payload[1] !== 0x50) return null; // "JP"
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  return { instance: view.getUint16(2), sequence: view.getUint32(4), box: payload.subarray(8) };
}

// ---------------------------------------------------------------------------------------------------------------
// Reading what the block says. Sections are those of the specification 2.4: 11.1.4 (boxes), 10.2 (claim), 18.15
// (actions), 18.28 (AI disclosure).

export interface JumbfBox {
  type: string;
  /** Label of a superbox, e.g. "c2pa.actions.v2". */
  label: string;
  /** First four letters of a superbox's type, e.g. "c2ma" for a manifest. */
  kind: string;
  children: JumbfBox[];
  /** Content of an ordinary box. */
  data: Uint8Array;
}

const MAX_BOXES = 5_000;

export function readJumbf(bytes: Uint8Array): JumbfBox[] {
  let count = 0;
  const read = (b: Uint8Array, depth: number): JumbfBox[] => {
    const out: JumbfBox[] = [];
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let at = 0; at + 8 <= b.length; ) {
      let size = view.getUint32(at);
      let head = 8;
      if (size === 0) size = b.length - at;
      else if (size === 1 && at + 16 <= b.length) {
        size = Number(view.getBigUint64(at + 8));
        head = 16;
      }
      if (size < head || size > b.length - at || ++count > MAX_BOXES) break;
      const type = tag(b, at + 4);
      const content = b.subarray(at + head, at + size);
      at += size;
      const box: JumbfBox = { type, label: "", kind: "", children: [], data: content };
      if (type === "jumb" && depth < 12) {
        const [about, ...children] = read(content, depth + 1);
        if (about?.type === "jumd" && about.data.length >= 17) {
          box.kind = tag(about.data, 0);
          // Bit 2 of the toggles says that a label follows, ended by a zero byte.
          if (about.data[16]! & 2) {
            const end = about.data.indexOf(0, 17);
            box.label = new TextDecoder().decode(about.data.subarray(17, end < 0 ? undefined : end));
          }
        }
        box.children = children;
      }
      out.push(box);
    }
    return out;
  };
  return read(bytes, 0);
}

export interface CredentialStep {
  /** For example "c2pa.created". */
  action: string;
  /** The address of an IPTC or C2PA source type. */
  sourceType?: string;
  tool?: string;
  when?: string;
  description?: string;
}

export interface CredentialManifest {
  label: string;
  /** The program that wrote the claim. */
  tool?: string;
  steps: CredentialStep[];
  /** Pictures that went into this one. `parent` is the picture it was edited from, any other is a part of it. */
  ingredients: { parent: boolean; sourceType?: string; manifest?: string }[];
  /** Models named in an AI disclosure. Present, even if empty, when there is one. */
  aiDisclosure?: string[];
  /** The decoded claim and assertions, for display. */
  raw: { name: string; value: unknown }[];
}

export interface Credentials {
  /** Oldest first. The last one is about the file itself, the others about pictures it was made from. */
  manifests: CredentialManifest[];
  /** Some part was compressed or damaged and is not in the list. */
  incomplete: boolean;
}

type Json = Record<string, unknown>;
const isMap = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array);
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : undefined);
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** "Example Editor 2.0" from a generator-info map, or the plain text older files have. */
function toolName(v: unknown): string | undefined {
  if (typeof v === "string") return str(v);
  if (!isMap(v)) return undefined;
  const name = str(v.name);
  const version = str(v.version);
  return name && version ? `${name} ${version}` : name;
}

export function readCredentials(store: Uint8Array): Credentials {
  const root = readJumbf(store).find((b) => b.kind === "c2pa");
  let incomplete = !root;
  const manifests: CredentialManifest[] = [];

  for (const box of root?.children ?? []) {
    if (box.type !== "jumb") continue;
    if (box.kind === "c2cm" || box.children.some((c) => c.type === "brob")) {
      incomplete = true; // compressed with Brotli, which browsers do not offer to a page
      continue;
    }
    if (box.kind !== "c2ma" && box.kind !== "c2um") continue;
    const manifest: CredentialManifest = { label: box.label, steps: [], ingredients: [], raw: [] };

    const decode = (b: JumbfBox): unknown => {
      const part = b.children.find((c) => c.type === "cbor" || c.type === "json");
      if (!part) return undefined;
      try {
        const value: unknown = part.type === "cbor" ? decodeCbor(part.data) : JSON.parse(new TextDecoder().decode(part.data));
        manifest.raw.push({ name: b.label, value });
        return value;
      } catch {
        incomplete = true;
        return undefined;
      }
    };

    const claimBox = box.children.find((c) => /^c2pa\.claim(\.v\d+)?$/.test(c.label));
    const claim = claimBox && decode(claimBox);
    if (isMap(claim)) manifest.tool = toolName(claim.claim_generator_info) ?? toolName(listOf(claim.claim_generator_info)[0]) ?? toolName(claim.claim_generator);
    else incomplete = true;

    for (const assertion of box.children.find((c) => c.label === "c2pa.assertions")?.children ?? []) {
      const value = decode(assertion);
      if (!isMap(value)) continue;
      // A second one of a kind is called "c2pa.actions.v2__1".
      const name = assertion.label.replace(/__\d+$/, "");
      if (/^c2pa\.actions(\.v\d+)?$/.test(name)) {
        const agents = listOf(value.softwareAgents);
        for (const step of listOf(value.actions)) {
          if (!isMap(step)) continue;
          const action = str(step.action);
          if (!action) continue;
          const parameters = isMap(step.parameters) ? step.parameters : {};
          const entry: CredentialStep = { action };
          const tool = toolName(step.softwareAgent) ?? (typeof step.softwareAgentIndex === "number" ? toolName(agents[step.softwareAgentIndex]) : undefined);
          const sourceType = str(step.digitalSourceType);
          const when = str(step.when);
          const description = str(step.description) ?? str(parameters.description);
          if (tool) entry.tool = tool;
          if (sourceType) entry.sourceType = sourceType;
          if (when) entry.when = when;
          if (description) entry.description = description;
          manifest.steps.push(entry);
        }
      } else if (/^c2pa\.ingredient(\.v\d+)?$/.test(name)) {
        const sourceType = str(value.digitalSourceType);
        const link = isMap(value.activeManifest) ? value.activeManifest : isMap(value.c2pa_manifest) ? value.c2pa_manifest : {};
        const from = /^self#jumbf=\/c2pa\/([^/]+)/.exec(str(link.url) ?? "")?.[1];
        manifest.ingredients.push({ parent: value.relationship === "parentOf", ...(sourceType ? { sourceType } : {}), ...(from ? { manifest: from } : {}) });
      } else if (name === "c2pa.ai-disclosure") {
        const model = str(value.modelName) ?? str(value.modelIdentifier);
        manifest.aiDisclosure = [...(manifest.aiDisclosure ?? []), ...(model ? [model] : [])];
      }
    }
    manifests.push(manifest);
  }
  return { manifests, incomplete };
}
