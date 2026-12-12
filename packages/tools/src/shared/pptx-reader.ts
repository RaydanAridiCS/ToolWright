import { strFromU8 } from "fflate";
import { checkArchiveSafety, checkXmlEntitySafety, FILE_LIMITS, FileLimitError } from "@toolwright/core/file-limits";
import { checkPptxFile, type PptxBlock, type PptxRun, type PptxSlide } from "@toolwright/core/pptx-markdown";
import { extractZipEntry, ZipError } from "@toolwright/core/zip-files";

/**
 * Reads the slides of a PowerPoint (.pptx) file in the browser: the slide order from presentation.xml, then each slide's
 * shapes. Only the XML parts are unpacked; pictures, video and fonts inside the file are never decompressed.
 */

export const PPTX_LIMITS = { slides: 500, xmlMB: 120 } as const;

const RELS_HYPERLINK = /\/hyperlink$/;
const RELS_NOTES = /\/notesSlide$/;

type Rels = Map<string, { type: string; target: string; external: boolean }>;

function parseXml(text: string): Document {
  checkXmlEntitySafety(text);
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("This presentation has a damaged part and could not be read.");
  return doc;
}

const children = (el: Element | null | undefined, name: string) => (el ? [...el.children].filter((child) => child.localName === name) : []);
const child = (el: Element | null | undefined, name: string) => children(el, name)[0];
const path = (el: Element | null | undefined, ...names: string[]) => names.reduce<Element | undefined>((at, name) => child(at, name), el ?? undefined);
const relId = (el: Element | undefined, name: string) => el?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", name) ?? el?.getAttribute(`r:${name}`) ?? null;

/** Joins a relationship target onto the folder of the part that refers to it ("../notesSlides/notesSlide1.xml"). */
function resolve(from: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const piece of target.split("/")) {
    if (piece === "..") parts.pop();
    else if (piece && piece !== ".") parts.push(piece);
  }
  return parts.join("/");
}

function relsPath(part: string): string {
  const slash = part.lastIndexOf("/");
  return `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`;
}

function readRels(files: Record<string, Uint8Array>, part: string): Rels {
  const map: Rels = new Map();
  const data = files[relsPath(part)];
  if (!data) return map;
  for (const rel of parseXml(strFromU8(data)).getElementsByTagNameNS("*", "Relationship")) {
    const id = rel.getAttribute("Id"), target = rel.getAttribute("Target");
    if (!id || !target) continue;
    const external = rel.getAttribute("TargetMode") === "External";
    map.set(id, { type: rel.getAttribute("Type") ?? "", target: external ? target : resolve(part, target), external });
  }
  return map;
}

function runsOf(paragraph: Element, rels: Rels): PptxRun[] {
  const runs: PptxRun[] = [];
  for (const node of paragraph.children) {
    if (node.localName === "br") { runs.push({ text: "", br: true }); continue; }
    if (node.localName !== "r" && node.localName !== "fld") continue;
    const text = child(node, "t")?.textContent ?? "";
    if (!text) continue;
    const props = child(node, "rPr");
    const on = (name: string) => { const value = props?.getAttribute(name); return value === "1" || value === "true"; };
    const link = relId(child(props, "hlinkClick"), "id");
    const target = link ? rels.get(link) : undefined;
    runs.push({ text: text.replace(/[\r\n]+/g, " "), bold: on("b"), italic: on("i"), href: target && RELS_HYPERLINK.test(target.type) && target.external ? target.target : undefined });
  }
  return runs;
}

type ShapeKind = "title" | "body" | "text" | "other";

/** What a shape's placeholder says it holds. A placeholder with no type is a body placeholder. */
function placeholderKind(shape: Element): ShapeKind {
  const ph = path(shape, "nvSpPr", "nvPr", "ph");
  if (!ph) return "text";
  const type = ph.getAttribute("type") ?? "body";
  if (type === "title" || type === "ctrTitle") return "title";
  if (type === "body" || type === "obj") return "body";
  if (type === "subTitle") return "text";
  // Slide numbers, dates and footers repeat on every slide and carry nothing worth reading.
  return type === "sldNum" || type === "dt" || type === "ftr" ? "other" : "text";
}

function paragraphs(body: Element | undefined, rels: Rels, bulletsByDefault: boolean): PptxBlock[] {
  const blocks: PptxBlock[] = [];
  for (const p of children(body, "p")) {
    const props = child(p, "pPr");
    const level = Math.max(0, Math.min(8, Number(props?.getAttribute("lvl") ?? 0) || 0));
    const list = child(props, "buAutoNum") ? "number" : child(props, "buChar") || child(props, "buBlip") ? "bullet" : child(props, "buNone") ? null : bulletsByDefault ? "bullet" : null;
    const runs = runsOf(p, rels);
    if (runs.some((run) => run.text.trim())) blocks.push({ kind: "paragraph", runs, level, list });
  }
  return blocks;
}

function tableRows(table: Element, rels: Rels): PptxRun[][][] {
  return children(table, "tr").map((row) => children(row, "tc").map((cell) => {
    if (cell.getAttribute("hMerge") === "1" || cell.getAttribute("vMerge") === "1") return [];
    const runs: PptxRun[] = [];
    for (const p of children(child(cell, "txBody"), "p")) {
      const line = runsOf(p, rels);
      if (!line.some((run) => run.text.trim())) continue;
      if (runs.length) runs.push({ text: "", br: true });
      runs.push(...line);
    }
    return runs;
  }));
}

function offset(shape: Element): { x: number; y: number } | null {
  const xfrm = path(shape, "spPr", "xfrm") ?? child(shape, "xfrm") ?? path(shape, "grpSpPr", "xfrm");
  const off = child(xfrm, "off");
  if (!off) return null;
  const x = Number(off.getAttribute("x")), y = Number(off.getAttribute("y"));
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

interface Shape { kind: ShapeKind; blocks: PptxBlock[]; title?: PptxRun[]; at: { x: number; y: number } | null }

function readShapes(tree: Element, rels: Rels): Shape[] {
  const shapes: Shape[] = [];
  for (const node of tree.children) {
    const at = offset(node);
    if (node.localName === "sp") {
      const kind = placeholderKind(node);
      if (kind === "other") continue;
      const body = child(node, "txBody");
      if (kind === "title") {
        const runs: PptxRun[] = [];
        for (const p of children(body, "p")) { const line = runsOf(p, rels); if (line.length) { if (runs.length) runs.push({ text: " " }); runs.push(...line); } }
        shapes.push({ kind, blocks: [], title: runs, at });
      } else shapes.push({ kind, blocks: paragraphs(body, rels, kind === "body"), at });
    } else if (node.localName === "graphicFrame") {
      const table = node.getElementsByTagNameNS("*", "tbl")[0];
      if (table) shapes.push({ kind: "text", blocks: [{ kind: "table", rows: tableRows(table, rels) }], at });
    } else if (node.localName === "pic") {
      const props = path(node, "nvPicPr", "cNvPr");
      shapes.push({ kind: "text", blocks: [{ kind: "image", alt: props?.getAttribute("descr") ?? "" }], at });
    } else if (node.localName === "grpSp") {
      const inner = readShapes(node, rels);
      shapes.push({ kind: "text", blocks: inner.flatMap((shape) => (shape.title ? [{ kind: "paragraph" as const, runs: shape.title, level: 0, list: null }] : shape.blocks)), at });
    }
  }
  return shapes;
}

function notesText(files: Record<string, Uint8Array>, part: string | undefined): string {
  const data = part ? files[part] : undefined;
  if (!data) return "";
  const tree = parseXml(strFromU8(data)).getElementsByTagNameNS("*", "spTree")[0];
  const lines: string[] = [];
  for (const shape of children(tree, "sp")) {
    if (path(shape, "nvSpPr", "nvPr", "ph")?.getAttribute("type") !== "body") continue;
    for (const p of children(child(shape, "txBody"), "p")) lines.push(runsOf(p, new Map()).map((run) => (run.br ? "\n" : run.text)).join("").trim());
  }
  return lines.join("\n").replace(/\n{2,}/g, "\n").trim();
}

export interface PptxReadResult { slides: PptxSlide[]; charts: number }

export function readPptx(name: string, bytes: Uint8Array): PptxReadResult {
  checkPptxFile(name, bytes.byteLength, bytes.subarray(0, 8));
  let total = 0;
  const files: Record<string, Uint8Array> = Object.create(null);
  try {
    const index = checkArchiveSafety(bytes, "pptx");
    const maxXmlBytes = PPTX_LIMITS.xmlMB * 1024 * 1024;
    for (const entry of index.entries) {
      if (entry.isDirectory) continue;
      if (!/^(\[Content_Types\]\.xml|ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/.+|notesSlides\/.+))$/.test(entry.safePath) || !/\.(xml|rels)$/.test(entry.safePath)) {
        continue;
      }
      const extracted = extractZipEntry(bytes, entry, {
        maxEntryBytes: FILE_LIMITS.pptx.maxEntryBytes,
        maxCompressionRatio: FILE_LIMITS.pptx.maxCompressionRatio,
      });
      total += extracted.length;
      if (total > maxXmlBytes) {
        throw new FileLimitError("This presentation has more text and layout than this tool can read at once. Split it into smaller files.");
      }
      files[entry.safePath] = extracted;
    }
  } catch (err) {
    if (err instanceof FileLimitError) throw err;
    if (err instanceof ZipError && /zip bomb|ratio|limit/i.test(err.message)) throw err;
    throw new Error("This file could not be opened as a presentation. Save it again as .pptx and try once more.");
  }
  const presentation = files["ppt/presentation.xml"];
  if (!presentation) throw new Error("This is not a PowerPoint presentation. Choose a .pptx file.");
  const rels = readRels(files, "ppt/presentation.xml");
  const ids = [...parseXml(strFromU8(presentation)).getElementsByTagNameNS("*", "sldId")];
  if (ids.length > PPTX_LIMITS.slides) throw new Error(`This presentation has ${ids.length} slides. Choose one with up to ${PPTX_LIMITS.slides}.`);
  let charts = 0;
  const slides: PptxSlide[] = [];
  ids.forEach((id, index) => {
    const part = rels.get(relId(id, "id") ?? "")?.target;
    const data = part ? files[part] : undefined;
    if (!part || !data) return;
    const doc = parseXml(strFromU8(data));
    const root = doc.documentElement;
    const slideRels = readRels(files, part);
    const tree = path(root, "cSld", "spTree");
    const shapes = tree ? readShapes(tree, slideRels) : [];
    charts += [...doc.getElementsByTagNameNS("*", "graphicData")].filter((g) => /\/(chart|diagram)$/.test(g.getAttribute("uri") ?? "")).length;
    // Read top to bottom, then left to right, when every shape says where it is; otherwise keep the file's order.
    const ordered = shapes.every((shape) => shape.at) ? [...shapes].sort((a, b) => a.at!.y - b.at!.y || a.at!.x - b.at!.x) : shapes;
    const title = ordered.find((shape) => shape.title)?.title ?? [];
    const notes = [...slideRels.values()].find((rel) => RELS_NOTES.test(rel.type))?.target;
    slides.push({
      number: index + 1,
      title,
      blocks: ordered.filter((shape) => !shape.title || shape.title !== title).flatMap((shape) => shape.title ? [{ kind: "paragraph" as const, runs: shape.title, level: 0, list: null }] : shape.blocks),
      notes: notesText(files, notes),
      hidden: root.getAttribute("show") === "0" || root.getAttribute("show") === "false",
    });
  });
  return { slides, charts };
}
