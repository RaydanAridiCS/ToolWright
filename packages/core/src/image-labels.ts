/**
 * Reads the labels in a JPEG, PNG or WebP that can say how the picture was made: Content Credentials (C2PA), the IPTC
 * fields in XMP, the text image generators write, and the software field. It reports what the file says. It checks no
 * signature and never judges from the picture itself.
 *
 * Sources, all read 2026-12-17:
 * - Source types and their wording: IPTC NewsCodes, https://cv.iptc.org/newscodes/digitalsourcetype/ (CC BY 4.0)
 * - DigitalSourceType, AISystemUsed, AISystemVersionUsed and AIPromptInformation: IPTC Photo Metadata Standard 2025.1,
 *   https://www.iptc.org/std/photometadata/specification/IPTC-PhotoMetadata
 * - Stable Diffusion web UI writes a "parameters" text to PNG, and the same text to the EXIF user comment of JPEG and
 *   WebP: modules/images.py, https://github.com/AUTOMATIC1111/stable-diffusion-webui
 * - ComfyUI writes "prompt" and "workflow" as JSON: nodes.py, https://github.com/comfyanonymous/ComfyUI
 * - InvokeAI writes "invokeai_metadata", "invokeai_workflow" and "invokeai_graph": image_files_disk.py,
 *   https://github.com/invoke-ai/InvokeAI
 */
import { Unzlib } from "fflate";
import { PNG_C2PA_CHUNK, WEBP_C2PA_CHUNK, isManifestStore, readCredentials, readJpegBoxPart, type Credentials } from "./content-credentials";
import { detectImageKind } from "./image-meta";
import { decodeEntities } from "./markdown-document";

export type AiUse = "made" | "edited";
export type LabelVerdict = "ai" | "labels" | "none";

export interface LabelStep {
  /** In plain words: "Created", "Cropped". */
  what: string;
  /** What the step says about the source, in IPTC's words. */
  source?: string;
  tool?: string;
  when?: string;
  note?: string;
  ai: AiUse | null;
}

export interface ImageLabel {
  kind: "credentials" | "iptc" | "generator" | "software" | "pointer";
  title: string;
  /** What the label says, as a sentence about the file. */
  says: string;
  ai: AiUse | null;
  /** The program that wrote the label, as it names itself. */
  tool?: string;
  steps?: LabelStep[];
}

export interface RawLabel {
  where: string;
  name: string;
  value: string;
}

export interface ImageLabels {
  kind: "jpeg" | "png" | "webp";
  verdict: LabelVerdict;
  labels: ImageLabel[];
  raw: RawLabel[];
  /** Part of a label is compressed or damaged and could not be read. */
  incomplete: boolean;
}

export const VERDICT_TEXT: Record<LabelVerdict, string> = {
  ai: "A label says this was made or edited with AI",
  labels: "Labels found, none mentions AI",
  none: "No label found",
};

// ---------------------------------------------------------------------------------------------------------------
// What the source types mean

/** IPTC's names for its terms, and which of them say that generative AI was used. */
const SOURCE_TYPES: Record<string, [name: string, ai: AiUse | null]> = {
  trainedAlgorithmicMedia: ["Created using Generative AI", "made"],
  trainedAlgorithmicData: ["Data made with a trained model", "made"],
  compositeWithTrainedAlgorithmicMedia: ["Edited using Generative AI", "edited"],
  compositeSynthetic: ["Composite including generative AI elements", "edited"],
  // These two leave it open: "may or may not be generative AI", "generative AI and/or captured elements".
  composite: ["Composite of elements", null],
  virtualRecording: ["Virtual event recording", null],
  digitalCapture: ["Digital capture sampled from real life", null],
  computationalCapture: ["Multi-frame computational capture sampled from real life", null],
  negativeFilm: ["Digitised from a transparent negative", null],
  positiveFilm: ["Digitised from a transparent positive", null],
  print: ["Digitised from a non-transparent medium", null],
  minorHumanEdits: ["Original media with minor human edits", null],
  humanEdits: ["Human-edited media", null],
  algorithmicallyEnhanced: ["Algorithmically-altered media", null],
  softwareImage: ["Created by software", null],
  digitalArt: ["Digital art", null],
  digitalCreation: ["Digital creation", null],
  dataDrivenMedia: ["Data-driven media", null],
  algorithmicMedia: ["Pure algorithmic media", null],
  screenCapture: ["Screen capture", null],
  compositeCapture: ["Composite of captured elements", null],
  empty: ["Started as an empty file", null],
};

/** Terms whose definition leaves it open whether AI was used. */
const OPEN_TERMS = new Set(["Composite of elements", "Virtual event recording"]);
const openNote = (name: string | undefined) => (name && OPEN_TERMS.has(name) ? " This term leaves open whether AI was used." : "");

/** Reads an address such as "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia", or its last part. */
export function sourceTypeMeaning(value: string): { name: string; ai: AiUse | null } {
  const term = value.trim().split(/[/:#]/).pop() ?? "";
  const key = Object.keys(SOURCE_TYPES).find((k) => k.toLowerCase() === term.toLowerCase());
  const known = key ? SOURCE_TYPES[key]! : null;
  return known ? { name: known[0], ai: known[1] } : { name: term.slice(0, 80) || "Unknown source type", ai: null };
}

/** Programs and services that make pictures with AI, for the fields that hold only a name. */
// "Imagen" alone is also the Spanish word for picture, so it needs a number behind it.
const GENERATORS = /\b(?:dall[·\-\s]?e|midjourney|stable[\s-]?diffusion|comfyui|invoke\s?ai|novelai|firefly|chatgpt|gpt-image|gpt-4o|google gemini|imagen \d|ideogram|leonardo\.ai|automatic1111|openai)\b/i;
const namesGenerator = (text: string | undefined) => !!text && GENERATORS.test(text);

const ACTIONS: Record<string, string> = {
  addedText: "Text added", adjustedColor: "Colours changed", color_adjustments: "Colours changed", converted: "File format changed", created: "Created",
  cropped: "Cropped", deleted: "Parts deleted", drawing: "Drawn on", edited: "Edited", "edited.metadata": "Metadata edited", enhanced: "Enhanced", filtered: "Filter applied",
  opened: "Opened", orientation: "Turned or flipped", placed: "Another picture placed in it", published: "Published", redacted: "Part of the history removed", removed: "A placed picture removed",
  repackaged: "Repackaged", resized: "Resized", "resized.proportional": "Resized", transcoded: "Re-encoded", translated: "Translated", unknown: "Changed in an unknown way",
  watermarked: "Invisible watermark added", "watermarked.bound": "Invisible watermark added", "watermarked.unbound": "Invisible watermark added",
};
const actionName = (action: string) => ACTIONS[action.replace(/^c2pa\./, "")] ?? action.slice(0, 80);

// ---------------------------------------------------------------------------------------------------------------
// The containers

interface Found {
  store: Uint8Array | null;
  xmp: string;
  exif: Uint8Array | null;
  /** PNG text: key and value. */
  text: [string, string][];
  incomplete: boolean;
}

const MAX_TEXT = 4_000_000;
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const latin1 = (b: Uint8Array) => new TextDecoder("latin1").decode(b);
const utf8 = (b: Uint8Array) => new TextDecoder().decode(b);
const startsWith = (b: Uint8Array, text: string) => b.length >= text.length && ascii(b, 0, text.length) === text;

const XMP_HEAD = "http://ns.adobe.com/xap/1.0/\0";
const XMP_MORE = "http://ns.adobe.com/xmp/extension/\0";

function readJpeg(b: Uint8Array): Found {
  const out: Found = { store: null, xmp: "", exif: null, text: [], incomplete: false };
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const boxes = new Map<number, { sequence: number; box: Uint8Array }[]>();
  const more: { offset: number; data: Uint8Array }[] = [];
  let at = 2;
  while (at + 4 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    const size = view.getUint16(at + 2);
    if (size < 2 || at + 2 + size > b.length) {
      out.incomplete = true;
      break;
    }
    const payload = b.subarray(at + 4, at + 2 + size);
    if (marker === 0xe1 && startsWith(payload, "Exif\0\0")) out.exif ??= payload.subarray(6);
    else if (marker === 0xe1 && startsWith(payload, XMP_HEAD)) out.xmp += utf8(payload.subarray(XMP_HEAD.length));
    else if (marker === 0xe1 && startsWith(payload, XMP_MORE) && payload.length > XMP_MORE.length + 40) {
      // 32 bytes of digest, 4 bytes of total length, 4 bytes of offset.
      const from = XMP_MORE.length + 36;
      more.push({ offset: new DataView(payload.buffer, payload.byteOffset).getUint32(from), data: payload.subarray(from + 4) });
    } else if (marker === 0xeb) {
      const part = readJpegBoxPart(payload);
      if (part) boxes.set(part.instance, [...(boxes.get(part.instance) ?? []), part]);
    }
    at += 2 + size;
  }
  if (more.length) out.xmp += utf8(join(more.sort((x, y) => x.offset - y.offset).map((m) => m.data)));
  for (const parts of boxes.values()) {
    parts.sort((x, y) => x.sequence - y.sequence);
    // Every part repeats the 8 bytes of length and type; only the first one keeps them.
    const box = join(parts.map((p, i) => (i === 0 ? p.box : p.box.subarray(8))));
    if (isManifestStore(box)) out.store = box;
  }
  return out;
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Unpacks a compressed text, up to a size that no label needs, so a small file cannot fill the memory. */
function inflate(data: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let size = 0;
  const unzip = new Unzlib((part) => {
    size += part.length;
    if (size > MAX_TEXT) throw new Error("The compressed text is too large.");
    parts.push(part);
  });
  // In small steps, so the check above runs before much is unpacked.
  for (let at = 0; at < data.length; at += 4096) unzip.push(data.subarray(at, at + 4096), at + 4096 >= data.length);
  return join(parts);
}

function readPng(b: Uint8Array): Found {
  const out: Found = { store: null, xmp: "", exif: null, text: [], incomplete: false };
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = 8; at + 12 <= b.length; ) {
    const size = view.getUint32(at);
    const type = ascii(b, at + 4, 4);
    if (size > b.length - at - 12) {
      out.incomplete = true;
      break;
    }
    const data = b.subarray(at + 8, at + 8 + size);
    at += 12 + size;
    try {
      if (type === PNG_C2PA_CHUNK) out.store = data;
      else if (type === "eXIf") out.exif = data;
      else if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
        const end = data.indexOf(0);
        if (end < 1) continue;
        const key = latin1(data.subarray(0, end));
        let value: string;
        if (type === "tEXt") value = latin1(data.subarray(end + 1));
        else if (type === "zTXt") value = latin1(inflate(data.subarray(end + 2)));
        else {
          // Compressed or not, method, language, translated key, then the text.
          const language = data.indexOf(0, end + 3);
          const translated = data.indexOf(0, language + 1);
          if (language < 0 || translated < 0) continue;
          const body = data.subarray(translated + 1);
          value = utf8(data[end + 1] === 1 ? inflate(body) : body);
        }
        if (key === "XML:com.adobe.xmp") out.xmp += value;
        else out.text.push([key, value]);
      } else if (type === "IEND") break;
    } catch {
      out.incomplete = true;
    }
  }
  return out;
}

function readWebp(b: Uint8Array): Found {
  const out: Found = { store: null, xmp: "", exif: null, text: [], incomplete: false };
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = 12; at + 8 <= b.length; ) {
    const type = ascii(b, at, 4);
    const size = view.getUint32(at + 4, true);
    if (size > b.length - at - 8) {
      out.incomplete = true;
      break;
    }
    const data = b.subarray(at + 8, at + 8 + size);
    if (type === WEBP_C2PA_CHUNK) out.store = data;
    else if (type === "XMP ") out.xmp += utf8(data);
    else if (type === "EXIF") out.exif = startsWith(data, "Exif\0\0") ? data.subarray(6) : data;
    at += 8 + size + (size % 2);
  }
  return out;
}

/** The software, description and user comment fields of an EXIF block. */
export function readExifText(tiff: Uint8Array): { software?: string; description?: string; comment?: string } {
  const out: { software?: string; description?: string; comment?: string } = {};
  if (tiff.length < 8) return out;
  const little = ascii(tiff, 0, 2) === "II";
  if (!little && ascii(tiff, 0, 2) !== "MM") return out;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const readDirectory = (at: number, depth: number) => {
    if (at < 8 || at + 2 > tiff.length || depth > 1) return;
    const count = view.getUint16(at, little);
    for (let i = 0; i < count && at + 14 + i * 12 <= tiff.length; i++) {
      const entry = at + 2 + i * 12;
      const id = view.getUint16(entry, little);
      const type = view.getUint16(entry + 2, little);
      const n = view.getUint32(entry + 4, little);
      if (id === 0x8769) readDirectory(view.getUint32(entry + 8, little), depth + 1);
      if ((id !== 0x0131 && id !== 0x010e && id !== 0x9286) || (type !== 2 && type !== 7) || n > MAX_TEXT) continue;
      const from = n <= 4 ? entry + 8 : view.getUint32(entry + 8, little);
      if (from + n > tiff.length) continue;
      const data = tiff.subarray(from, from + n);
      if (id === 0x9286) out.comment = userComment(data, little);
      else {
        const text = utf8(data).replace(/\0[\s\S]*$/, "").trim();
        if (text) out[id === 0x0131 ? "software" : "description"] = text;
      }
    }
  };
  readDirectory(view.getUint32(4, little), 0);
  return out;
}

/** A user comment starts with eight bytes that name its character set. */
function userComment(data: Uint8Array, little: boolean): string {
  const body = data.subarray(8);
  if (!startsWith(data, "UNICODE")) return utf8(startsWith(data, "ASCII") ? body : data).replace(/\0/g, "").trim();
  // Writers disagree on the byte order, so the one that gives zero bytes where Latin letters have them wins.
  let even = 0;
  let odd = 0;
  for (let i = 0; i + 1 < Math.min(body.length, 400); i += 2) {
    if (body[i] === 0) even++;
    if (body[i + 1] === 0) odd++;
  }
  const isLittle = even === odd ? little : odd > even;
  return new TextDecoder(isLittle ? "utf-16le" : "utf-16be").decode(body).replace(/\0/g, "").trim();
}

// ---------------------------------------------------------------------------------------------------------------
// XMP is read by the name of the field, whatever prefix it has.

function xmpValue(xmp: string, name: string): string | undefined {
  const attribute = new RegExp(`[\\s:]${name}\\s*=\\s*(?:"([^"]{0,20000})"|'([^']{0,20000})')`).exec(xmp);
  const element = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]{0,400})?>([\\s\\S]{0,20000}?)</(?:[\\w-]+:)?${name}>`).exec(xmp);
  const resource = new RegExp(`<(?:[\\w-]+:)?${name}\\s[^>]{0,400}?resource\\s*=\\s*["']([^"']{0,2000})["']`).exec(xmp);
  const value = attribute?.[1] ?? attribute?.[2] ?? resource?.[1] ?? element?.[1]?.replace(/<[^>]*>/g, " ");
  return value === undefined ? undefined : decodeEntities(value).replace(/\s+/g, " ").trim() || undefined;
}

function xmpHistory(xmp: string): LabelStep[] {
  const history = /<(?:[\w-]+:)?History[\s>][\s\S]*?<\/(?:[\w-]+:)?History>/.exec(xmp)?.[0];
  if (!history) return [];
  return history
    .split(/<rdf:li/)
    .slice(1, 201)
    .flatMap((item): LabelStep[] => {
      const action = xmpValue(item, "action");
      if (!action) return [];
      const tool = xmpValue(item, "softwareAgent");
      const when = xmpValue(item, "when");
      const source = xmpValue(item, "digitalSourceType") ?? xmpValue(item, "DigitalSourceType");
      const meaning = source ? sourceTypeMeaning(source) : null;
      return [{ what: action[0]!.toUpperCase() + action.slice(1, 80), ai: meaning?.ai ?? (namesGenerator(tool) ? "edited" : null), ...(tool ? { tool } : {}), ...(when ? { when } : {}), ...(meaning ? { source: meaning.name } : {}) }];
    });
}

// ---------------------------------------------------------------------------------------------------------------
// The labels

function credentialsLabel({ manifests }: Credentials): ImageLabel {
  // The last manifest is about the file itself. It and the pictures it was edited from tell how the whole picture came
  // to be. Every other manifest is about a part of it, so "made with AI" there means that AI made a part.
  const whole = new Set<string>();
  for (let next = manifests[manifests.length - 1]; next && !whole.has(next.label); ) {
    whole.add(next.label);
    const parent = next.ingredients.find((i) => i.parent)?.manifest;
    next = manifests.find((m) => m.label === parent);
  }
  const declared: (AiUse | null)[] = [];
  const named: string[] = [];
  const steps = manifests.flatMap((m): LabelStep[] => {
    const isWhole = whole.has(m.label);
    const count = (ai: AiUse | null) => declared.push(ai && !isWhole ? "edited" : ai);
    return [
      ...m.steps.map((s): LabelStep => {
        const meaning = s.sourceType ? sourceTypeMeaning(s.sourceType) : null;
        const tool = s.tool ?? m.tool;
        count(meaning?.ai ?? null);
        if (namesGenerator(s.tool)) named.push(s.tool!);
        const ai = meaning?.ai ?? (namesGenerator(s.tool) ? (s.action === "c2pa.created" ? "made" : "edited") : null);
        return { what: actionName(s.action), ai, ...(meaning ? { source: meaning.name } : {}), ...(tool ? { tool } : {}), ...(s.when ? { when: s.when } : {}), ...(s.description ? { note: s.description } : {}) };
      }),
      ...m.ingredients.flatMap((i): LabelStep[] => {
        if (!i.sourceType) return [];
        const meaning = sourceTypeMeaning(i.sourceType);
        count(meaning.ai && !i.parent ? "edited" : meaning.ai);
        return [{ what: i.parent ? "Edited from another picture" : "Another picture used", source: meaning.name, ai: meaning.ai }];
      }),
      ...(m.aiDisclosure ? [{ what: "AI disclosure", ai: "edited" as const, ...(m.aiDisclosure.length ? { note: `Model: ${m.aiDisclosure.join(", ")}` } : {}) }] : []),
    ];
  });
  for (const m of manifests) if (namesGenerator(m.tool)) named.push(m.tool!);
  const tool = manifests[manifests.length - 1]?.tool;
  const says = strongest(declared);
  const disclosed = manifests.some((m) => m.aiDisclosure);
  const open = openNote(steps.find((s) => openNote(s.source))?.source);
  return {
    kind: "credentials",
    title: "Content Credentials (C2PA)",
    says:
      says === "made"
        ? "The file says it was made with AI."
        : says === "edited"
          ? "The file says it was edited with AI, or that a part of it was made with AI."
          : disclosed
            ? "The file holds an AI disclosure, which names an AI model that was used."
            : named.length
              ? `The file names ${named[0]}, which makes pictures with AI. It does not say what AI did here.`
              : steps.length
                ? `The file tells how it was made. It does not mention AI.${open}`
                : "The file holds Content Credentials, but no step that says how it was made.",
    ai: says ?? (disclosed || named.length ? "edited" : null),
    ...(tool ? { tool } : {}),
    ...(steps.length ? { steps } : {}),
  };
}

const strongest = (uses: (AiUse | null)[]): AiUse | null => (uses.includes("made") ? "made" : uses.includes("edited") ? "edited" : null);

/** The generator a text belongs to, or null for any other text. */
function generatorOf(key: string, value: string): string | null {
  if (/^invokeai_(?:metadata|workflow|graph)$/.test(key)) return "InvokeAI";
  if ((key === "parameters" || key === "UserComment") && /\bSteps: \d+/.test(value) && /\b(?:Sampler|CFG scale|Seed): /.test(value)) return "Stable Diffusion web UI, or a program that writes the same format";
  if (key === "prompt" && /"class_type"\s*:/.test(value)) return "ComfyUI";
  if (key === "workflow" && /"nodes"\s*:/.test(value) && /"links"\s*:/.test(value)) return "ComfyUI";
  return null;
}

const show = (value: unknown): string =>
  JSON.stringify(
    value,
    (_, v: unknown) => (v instanceof Uint8Array ? `(${v.length} bytes)` : typeof v === "bigint" ? v.toString() : typeof v === "string" && v.length > 2_000 ? `${v.slice(0, 2_000)}…` : v),
    2,
  ) ?? "";

export function readImageLabels(bytes: Uint8Array): ImageLabels {
  const kind = detectImageKind(bytes);
  if (kind !== "jpeg" && kind !== "png" && kind !== "webp") throw new Error("This page reads JPEG, PNG and WebP files. Converting another format first can remove the labels, so a converted copy tells you less.");
  const found = kind === "jpeg" ? readJpeg(bytes) : kind === "png" ? readPng(bytes) : readWebp(bytes);
  const labels: ImageLabel[] = [];
  const raw: RawLabel[] = [];
  let incomplete = found.incomplete;

  if (found.store) {
    const credentials = readCredentials(found.store);
    incomplete ||= credentials.incomplete;
    labels.push(credentialsLabel(credentials));
    credentials.manifests.forEach((m, i) => {
      const where = credentials.manifests.length > 1 ? `Content Credentials, part ${i + 1}` : "Content Credentials";
      for (const { name, value } of m.raw) raw.push({ where, name, value: show(value) });
    });
  }

  const sourceType = xmpValue(found.xmp, "DigitalSourceType");
  const system = xmpValue(found.xmp, "AISystemUsed");
  const version = xmpValue(found.xmp, "AISystemVersionUsed");
  const prompt = xmpValue(found.xmp, "AIPromptInformation");
  const creator = xmpValue(found.xmp, "CreatorTool");
  if (sourceType || system || prompt) {
    const meaning = sourceType ? sourceTypeMeaning(sourceType) : null;
    const ai = meaning?.ai ?? (system || prompt ? "made" : null);
    const parts = [
      meaning ? `The file gives its source as "${meaning.name}".${openNote(meaning.name)}` : "",
      system ? `It names the AI system ${[system, version].filter(Boolean).join(" ").slice(0, 200)}.` : "",
      prompt ? "It holds the prompt that was given to an AI system." : "",
    ];
    labels.push({ kind: "iptc", title: "IPTC source fields", says: parts.filter(Boolean).join(" "), ai, ...(creator ? { tool: creator } : {}) });
  }
  for (const [name, value] of [["DigitalSourceType", sourceType], ["AISystemUsed", system], ["AISystemVersionUsed", version], ["AIPromptInformation", prompt], ["CreatorTool", creator]] as const) if (value) raw.push({ where: "XMP", name, value });

  const history = xmpHistory(found.xmp);
  if (history.length) {
    const ai = strongest(history.map((s) => s.ai));
    labels.push({ kind: "software", title: "Edit history (XMP)", says: ai ? "One of the steps mentions AI." : `The file lists ${history.length === 1 ? "one step" : `${history.length} steps`}. None mentions AI.`, ai, steps: history });
  }

  const exif = found.exif ? readExifText(found.exif) : {};
  const texts: [string, string, string][] = found.text.map(([key, value]) => ["PNG text", key, value]);
  if (exif.comment) texts.push(["EXIF", "UserComment", exif.comment]);
  const byGenerator = new Map<string, string[]>();
  for (const [where, key, value] of texts) {
    const generator = generatorOf(key, value);
    if (generator) byGenerator.set(generator, [...(byGenerator.get(generator) ?? []), key]);
    raw.push({ where, name: key, value: value.slice(0, 20_000) });
  }
  for (const [generator, keys] of byGenerator) {
    labels.push({ kind: "generator", title: "Text from an image generator", says: `The file holds the settings of an AI image generator (${keys.join(", ")}).`, ai: "made", tool: generator });
  }

  const software = exif.software ?? found.text.find(([key]) => key.toLowerCase() === "software")?.[1]?.trim() ?? creator;
  if (software) {
    const ai = namesGenerator(software) ? ("made" as const) : null;
    labels.push({ kind: "software", title: "Software field", says: ai ? `The file names ${software.slice(0, 200)}, which makes pictures with AI.` : `The file was last written by ${software.slice(0, 200)}, as it says itself. That does not mention AI.`, ai, tool: software.slice(0, 200) });
    if (exif.software) raw.push({ where: "EXIF", name: "Software", value: exif.software });
  }
  if (exif.description) raw.push({ where: "EXIF", name: "ImageDescription", value: exif.description });

  const pointer = xmpValue(found.xmp, "provenance");
  if (pointer && !found.store) {
    labels.push({ kind: "pointer", title: "Content Credentials stored elsewhere", says: "The file points to Content Credentials at another address. This page does not open it.", ai: null });
    raw.push({ where: "XMP", name: "provenance", value: pointer });
  }

  return { kind, verdict: labels.some((l) => l.ai) ? "ai" : labels.length ? "labels" : "none", labels, raw, incomplete };
}
