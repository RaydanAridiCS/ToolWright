/**
 * Names the real type of a file, compares it with the ending of its name and marks the tricks. It asks for small pieces
 * of the file only, so the size does not matter. Nothing is unpacked, run or shown.
 */
import { fileKind, kindsOfExtension, sniffFileKind, type FileKind } from "./file-signatures";
import { detectDroppedFiles } from "./input-detect";

/** Gives `length` bytes from `start`, or fewer at the end of the file. */
export type ReadPart = (start: number, length: number) => Promise<Uint8Array>;

export interface FileTrap {
  id: "two-endings" | "direction" | "spaces" | "program" | "script" | "macros";
  title: string;
  why: string;
  tone: "strong" | "weak";
}

export interface FileReport {
  name: string;
  size: number;
  /** The ending in lower case without the dot, or "" when there is none. */
  ext: string;
  /** Null when no known type fits. */
  kind: FileKind | null;
  /** What to call it: the name of the type, "Unknown" or "Empty file". */
  label: string;
  /** Something more about the type, in one sentence. */
  detail?: string;
  fit: "match" | "mismatch" | "no-ending" | "unfamiliar" | "unknown";
  fitText: string;
  /** The name with a fitting ending, for a file that has none. */
  suggestedName?: string;
  traps: FileTrap[];
  /** The first bytes. */
  head: Uint8Array;
  tool?: { slug: string; label: string; handoff: boolean };
}

const HEAD_BYTES = 4_100;

// ---------------------------------------------------------------------------------------------------------------
// Text or not

/** The text at the start of a file, or null when it is not text. Looks at the first few kilobytes only. */
export function readTextStart(head: Uint8Array): { text: string; encoding: string } | null {
  if (head.length >= 2 && ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff))) {
    const encoding = head[0] === 0xff ? "utf-16le" : "utf-16be";
    const text = new TextDecoder(encoding).decode(head.subarray(0, head.length & ~1));
    return isPlain(text) ? { text, encoding: "UTF-16" } : null;
  }
  if (head.includes(0)) return null;
  const cut = head.length >= HEAD_BYTES;
  for (let drop = 0; drop <= (cut ? 3 : 0); drop++) {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(head.subarray(0, head.length - drop));
      return isPlain(text) ? { text, encoding: "UTF-8" } : null;
    } catch {
      // A character may be cut in two at the end of the piece.
    }
  }
  // An older encoding: letters with accents are single bytes there, between plain ones.
  const text = new TextDecoder("windows-1252").decode(head);
  const plain = head.reduce((n, b) => n + (b < 128 ? 1 : 0), 0);
  return isPlain(text) && plain >= head.length * 0.7 && head.length >= 16 ? { text, encoding: "an older encoding" } : null;
}
/** No control characters apart from tab, line ends, form feed and the escape of coloured logs. */
const isPlain = (text: string) => !/\p{Cc}/u.test(text.replace(/[\t\n\r\f\u0085]/g, "").replaceAll(String.fromCharCode(27), ""));

/** These are written as text or start with text, so finding text in them means nothing. */
const TEXT_LIKE = new Set(["pdf", "ps", "rtf", "amr"]);

function kindOfText(text: string): { kind: FileKind; detail?: string } {
  const start = text.replace(/^\uFEFF/, "");
  const shebang = /^#![ \t]*(\S+)(?:[ \t]+(?:-S[ \t]+)?(\S+))?/.exec(start);
  if (shebang) {
    const program = (/\/env$/.test(shebang[1]!) && shebang[2] ? shebang[2] : shebang[1]!).split("/").pop()!.slice(0, 40);
    return { kind: fileKind("script"), detail: `Its first line asks for the program ${program}.` };
  }
  // Declarations, comments and white space can stand in front of the first tag.
  let rest = start.trimStart();
  for (let i = 0; i < 20; i++) {
    const skip = rest.startsWith("<!--") ? rest.indexOf("-->") + 3 : rest.startsWith("<?") ? rest.indexOf("?>") + 2 : /^<!doctype (?!html)/i.test(rest) ? rest.indexOf(">") + 1 : 0;
    if (skip < 4) break;
    rest = rest.slice(skip).trimStart();
  }
  if (/^<svg[\s>]/i.test(rest)) return { kind: fileKind("svg") };
  if (/^<(?:!doctype html|html[\s>])/i.test(rest)) return { kind: fileKind("html") };
  if (/^<\?xml[\s?]/.test(start.trimStart())) return { kind: fileKind("xml") };
  return { kind: fileKind("text") };
}

// ---------------------------------------------------------------------------------------------------------------
// Types that need more than the start

const u16 = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const u32 = (b: Uint8Array, i: number) => u16(b, i) + u16(b, i + 2) * 65_536;
const u64 = (b: Uint8Array, i: number) => u32(b, i) + u32(b, i + 4) * 4_294_967_296;

/** The names in the list of contents at the end of a ZIP file, or null when there is no readable one. */
export async function readZipNames(size: number, read: ReadPart): Promise<string[] | null> {
  const from = Math.max(0, size - 65_557);
  const tail = await read(from, size - from);
  let end = tail.length - 22;
  while (end >= 0 && !(u32(tail, end) === 0x06054b50 && end + 22 + u16(tail, end + 20) <= tail.length)) end--;
  if (end < 0) return null;
  let length = u32(tail, end + 12);
  // Something can stand in front of the archive, so count back from its end.
  let start = from + end - length;
  if (u32(tail, end + 16) === 0xffffffff || length === 0xffffffff || u16(tail, end + 10) === 0xffff) {
    if (end >= 20 && u32(tail, end - 20) === 0x07064b50) {
      const wide = await read(u64(tail, end - 12), 56);
      if (u32(wide, 0) !== 0x06064b50) return null;
      length = u64(wide, 40);
      start = u64(wide, 48);
    }
  }
  if (length === 0) return [];
  if (start < 0 || start + length > size) return null;
  const list = await read(start, Math.min(length, 8 * 1024 * 1024));
  if (u32(list, 0) !== 0x02014b50) return null;
  const names: string[] = [];
  const utf8 = new TextDecoder();
  for (let i = 0; i + 46 <= list.length && names.length < 50_000 && u32(list, i) === 0x02014b50; ) {
    const name = u16(list, i + 28);
    names.push(utf8.decode(list.subarray(i + 46, i + 46 + name)));
    i += 46 + name + u16(list, i + 30) + u16(list, i + 32);
  }
  return names;
}

function kindOfZip(names: string[], head: Uint8Array): { id: string; detail?: string; macros?: boolean } {
  const list = new Set(names);
  const some = (pattern: RegExp) => names.some((n) => pattern.test(n));
  if (list.has("[Content_Types].xml")) {
    const macros = some(/(?:^|\/)vbaProject\.bin$/i);
    if (list.has("xl/workbook.bin")) return { id: "xlsb", macros };
    for (const [folder, id] of [["word", "doc"], ["xl", "xls"], ["ppt", "ppt"]] as const) if (some(new RegExp(`^${folder}/(?:document|workbook|presentation)\\d*\\.xml$`, "i"))) return { id: `${id}${macros ? "m" : "x"}`, macros };
    if (some(/^Appx(?:Manifest|MetadataP?\/AppxBundleManifest)\.xml$/i) || some(/^AppxMetadata\//i)) return { id: "msix" };
  }
  // OpenDocument and EPUB files start with an entry that holds their type in plain text.
  if (u16(head, 26) === 8 && latin(head, 30, 38) === "mimetype") {
    const type = latin(head, 38 + u16(head, 28), 110 + u16(head, 28));
    if (type.startsWith("application/epub+zip")) return { id: "epub" };
    const open = /^application\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)/.exec(type)?.[1];
    if (open) return { id: { text: "odt", spreadsheet: "ods", presentation: "odp" }[open]!, macros: some(/^(?:Basic|Scripts)\/(?!.*script-l[bc]\.xml$).*\.(?:xml|py|js|bsh)$/i) };
  }
  if (list.has("AndroidManifest.xml")) return { id: "apk" };
  if (some(/^Payload\/[^/]+\.app\//)) return { id: "ipa" };
  if (some(/^Index\/(?:Document|Presentation|Tables\/.*)\.iwa$/) || list.has("Index.zip")) return { id: "iwork" };
  if (list.has("META-INF/MANIFEST.MF") && some(/\.class$/)) return { id: "jar" };
  return { id: "zip", detail: names.length === 0 ? "It is empty." : `It holds ${names.length.toLocaleString("en-US")} ${names.length === 1 ? "entry" : "entries"}.` };
}
const latin = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, Math.min(to, b.length)));

/** Old Office files are small file systems. The names in their directory say which program wrote them. */
async function kindOfOle(head: Uint8Array, read: ReadPart): Promise<{ id: string; macros?: boolean }> {
  const sector = 1 << Math.min(16, Math.max(7, u16(head, 30)));
  const names = new Set<string>();
  let installer = false;
  let next = u32(head, 48);
  for (let i = 0; i < 64 && next < 0xfffffff0; i++) {
    const part = await read((next + 1) * sector, sector);
    for (let e = 0; e + 128 <= part.length; e += 128) {
      const length = Math.min(64, u16(part, e + 64));
      if (length < 2 || part[e + 66] === 0) continue;
      names.add(new TextDecoder("utf-16le").decode(part.subarray(e, e + length - 2)));
      if (part[e + 66] === 5 && u32(part, e + 80) === 0x000c1084 && u32(part, e + 84) === 0 && u32(part, e + 92) === 0x46000000) installer = true;
    }
    // Where the next piece of the directory is stands in a table whose own places are listed in the header.
    const perTable = sector / 4;
    const table = Math.floor(next / perTable);
    if (table >= 109) break;
    const place = u32(head, 76 + table * 4);
    if (place >= 0xfffffff0) break;
    const link = await read((place + 1) * sector + (next % perTable) * 4, 4);
    const following = link.length === 4 ? u32(link, 0) : 0xffffffff;
    if (following === next) break;
    next = following;
  }
  const macros = names.has("_VBA_PROJECT_CUR") || names.has("_VBA_PROJECT") || names.has("Macros");
  if (installer) return { id: "msi" };
  if (names.has("EncryptedPackage")) return { id: "office-locked" };
  if (names.has("WordDocument")) return { id: "doc", macros };
  if (names.has("Workbook") || names.has("Book")) return { id: "xls", macros };
  if (names.has("PowerPoint Document")) return { id: "ppt", macros };
  if ([...names].some((n) => n.startsWith("__properties_version1.0") || n.startsWith("__substg1.0_"))) return { id: "msg" };
  return { id: "ole", macros };
}

async function kindOfProgram(head: Uint8Array, read: ReadPart): Promise<string> {
  const at = u32(head, 60);
  const part = head.length >= 64 && at >= 64 ? await read(at, 24) : new Uint8Array();
  if (latin(part, 0, 4) !== "PE\0\0") return "dos";
  return u16(part, 22) & 0x2000 ? "dll" : "exe";
}

// ---------------------------------------------------------------------------------------------------------------
// The name

/** Endings that start something when the file is opened, and where. */
const RUNS: Record<string, string> = {
  ...Object.fromEntries("exe com scr pif bat cmd ps1 psm1 vbs vbe js jse wsf wsh hta cpl msc gadget msi msp msix appx application appref-ms lnk url reg chm settingcontent-ms".split(" ").map((e) => [e, "Windows"])),
  ...Object.fromEntries("app command pkg dmg terminal workflow scpt applescript".split(" ").map((e) => [e, "macOS"])),
  ...Object.fromEntries("sh run desktop appimage deb rpm".split(" ").map((e) => [e, "Linux"])),
  jar: "a computer with Java", apk: "Android", ipa: "iOS",
};
/** Everyday endings that a name can carry in front of its real one. */
const EVERYDAY = new Set("pdf doc docx xls xlsx ppt pptx rtf txt csv jpg jpeg png gif webp heic bmp tif tiff svg mp3 wav m4a mp4 mov avi mkv zip rar html htm".split(" "));
/** Two endings are the custom here: archive.tar.gz, report.pdf.zip, photo.jpg.bak. */
const WRAPPERS = new Set("zip gz bz2 xz zst 7z rar asc sig gpg pgp enc bak old tmp part crdownload download torrent md5 sha256 json xml txt pdf".split(" "));

export function extensionOf(name: string): string {
  const m = /[^.\\/]\.([^.\\/\s]{1,20})[\s.]*$/u.exec(name.replace(/\p{Cf}/gu, ""));
  return m ? m[1]!.toLowerCase() : "";
}

/** The name with everything in it that cannot be seen, or that moves the rest, written out. */
export const visibleName = (name: string): string =>
  name
    .replace(/[\p{Cc}\p{Cf}\u115f\u1160\u2800\u3164\uffa0]/gu, (c) => `[U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}]`)
    .replace(/\s{3,}/gu, (run) => `[${run.length} spaces]`);

/** How a name with a "right to left" mark looks on screen: the part behind the mark is turned round. */
const shownName = (name: string) =>
  name.replace(/[\u202e\u202b\u2067]([^\u202c\u2069]*)[\u202c\u2069]?/gu, (_, part: string) => Array.from(part).reverse().join("")).replace(/\p{Cf}/gu, "");

function trapsInName(name: string, ext: string): FileTrap[] {
  const traps: FileTrap[] = [];
  if (/[\u202a-\u202e\u2066-\u2069]/u.test(name)) {
    traps.push({ id: "direction", tone: "strong", title: "A hidden mark turns part of the name round", why: `It can look like "${shownName(name).slice(0, 120)}", but the real ending is ${ext ? `.${ext}` : "missing"}.` });
  }
  const gap = /([\s\u115f\u1160\u2800\u3164\uffa0]{4,})\S*$/u.exec(name);
  if (gap && ext) traps.push({ id: "spaces", tone: "strong", title: "Many spaces stand before the real ending", why: `${gap[1]!.length} spaces push .${ext} out of sight in a narrow window.` });
  const before = extensionOf(name.replace(/\p{Cf}/gu, "").replace(/[\s.]+$/u, "").replace(/\.[^.]*$/u, "").replace(/\s+$/u, ""));
  if (ext && EVERYDAY.has(before) && before !== ext && !WRAPPERS.has(ext) && !(kindsOfExtension(before)[0] && kindsOfExtension(before)[0] === kindsOfExtension(ext)[0])) {
    traps.push({ id: "two-endings", tone: RUNS[ext] ? "strong" : "weak", title: "The name has two endings", why: `Only the last one counts, so this is a .${ext} file and not a .${before} file. Some systems hide the last ending.` });
  }
  return traps;
}

// ---------------------------------------------------------------------------------------------------------------
// The whole file

/** Tools for types that the home page box does not know. */
const TOOLS: Record<string, FileReport["tool"]> = {
  tiff: undefined,
  ...Object.fromEntries("mp3 wav flac ogg opus m4a aac".split(" ").map((id) => [id, { slug: "audio-trimmer", label: "Audio Trimmer & WAV Converter", handoff: false }])),
  ...Object.fromEntries("mp4 mov webm ogv".split(" ").map((id) => [id, { slug: "video-to-gif", label: "Video to GIF", handoff: false }])),
  ...Object.fromEntries(["xlsx", "xlsm"].map((id) => [id, { slug: "excel-to-csv", label: "Excel to CSV, TSV & JSON", handoff: true }])),
  pptx: { slug: "powerpoint-to-markdown", label: "PowerPoint to Markdown", handoff: false },
  twenc: { slug: "encrypt-file", label: "Encrypt & Decrypt File or Text", handoff: false },
  html: { slug: "html-formatter", label: "HTML Formatter", handoff: false },
  xml: { slug: "xml-formatter", label: "XML Formatter & Converter", handoff: false },
};
/** Types whose ending decides what the home page box offers. */
const BOX_KINDS = new Set(["pdf", "png", "jpeg", "gif", "webp", "avif", "bmp", "heic", "svg", "docx", "zip", "text"]);

function toolFor(kind: FileKind, ext: string, size: number, head: Uint8Array, text: string | undefined): FileReport["tool"] {
  if (kind.id in TOOLS) return TOOLS[kind.id];
  if (!BOX_KINDS.has(kind.id)) return undefined;
  const ending = kind.id === "text" ? (kind.also!.includes(ext) ? ext : "txt") : kind.ext[0]!;
  const best = detectDroppedFiles([{ name: `file.${ending}`, type: "", size, head, textSample: text }]);
  const first = best && best.kind !== "unknown-file" ? best.suggestions[0] : undefined;
  return first && { slug: first.slug, label: first.label, handoff: first.handoff };
}

const dot = (ext: string) => `.${ext}`;
const quoted = (kind: FileKind) => `"${kind.name}"`;

export async function identifyFile(name: string, size: number, read: ReadPart): Promise<FileReport> {
  const ext = extensionOf(name);
  const head = size > 0 ? await read(0, HEAD_BYTES) : new Uint8Array();
  const traps = trapsInName(name, ext);
  const report = { name, size, ext, head: head.slice(0, 64), traps };
  if (size === 0 || head.length === 0) return { ...report, kind: null, label: "Empty file", fit: "unknown", fitText: "There is nothing in it, so there is no type to find." };

  let kind = sniffFileKind(head);
  let detail: string | undefined;
  let macros = false;
  const text = readTextStart(head);
  // A letter or a list can start with "MZ" or "OTTO" as well. Those types have other bytes soon after.
  if (kind && text && !TEXT_LIKE.has(kind.id)) kind = null;

  if (kind?.id === "zip") {
    const names = await readZipNames(size, read);
    if (names) {
      const found = kindOfZip(names, head);
      [kind, detail, macros] = [fileKind(found.id), found.detail, Boolean(found.macros)];
    } else detail = "Its list of contents is missing or damaged, so it may also be an Office file or an app that is built as a ZIP.";
  } else if (kind?.id === "ole") {
    const found = await kindOfOle(head, read);
    [kind, macros] = [fileKind(found.id), Boolean(found.macros)];
  } else if (kind?.id === "exe") kind = fileKind(await kindOfProgram(head, read));
  else if ((!kind || kind.id === "bz2" || kind.id === "xz") && !text) {
    if (size > 32_774 && latin(await read(32_769, 5), 0, 5) === "CD001") kind = fileKind("iso");
    else if (size > 1024 && latin(await read(size - 512, 4), 0, 4) === "koly") kind = fileKind("dmg");
  }
  if (!kind && text) {
    ({ kind, detail } = kindOfText(text.text));
    if (kind.id === "text") detail = `The start of the file is text in ${text.encoding}.`;
  }

  // Programs, scripts and macros
  const system = RUNS[ext];
  const pretends = ext !== "" && kindsOfExtension(ext).some((k) => k.group !== "program" && k.group !== "script");
  if (kind?.group === "program") {
    traps.push({ id: "program", tone: pretends ? "strong" : "weak", title: pretends ? `A program with the ending ${dot(ext)}` : "This is a program", why: kind.id === "lnk" ? "A shortcut can start any command. Open it only if you made it yourself." : "Opening or installing it lets it do things on your device. Do that only if you know where it comes from." });
  } else if (kind?.id === "script" || (system && kind && (kind.group === "text" || kind.group === "data"))) {
    traps.push({ id: "script", tone: pretends && kind.id === "script" ? "strong" : "weak", title: "This is text that can run", why: system ? `On ${system}, opening a ${dot(ext)} file can run the commands in it. Read it in a text editor first.` : "It starts as a script, so it can run commands. Read it in a text editor first." });
  }
  if (macros) traps.push({ id: "macros", tone: "strong", title: "It contains macros", why: "Macros are small programs inside a document. If the program asks to enable them, say no unless you know who made the file and why." });

  if (!kind) {
    const claimed = kindsOfExtension(ext)[0];
    return { ...report, kind, label: "Unknown", ...(claimed ? { fit: "mismatch", fitText: `The ending ${dot(ext)} stands for ${quoted(claimed)}, but the file does not start like that. It may be damaged, encrypted or something else.` } : { fit: "unknown", fitText: "The first bytes fit none of the types this page knows, so it gives no answer." }) };
  }

  const result = { ...report, kind, label: kind.name, detail, tool: toolFor(kind, ext, size, head, text?.text) };
  const usual = dot(kind.ext[0]!);
  if (!ext) {
    const base = name.replace(/[\s.]+$/u, "");
    return { ...result, fit: "no-ending", fitText: kind.id === "text" ? "The name has no ending. Plain text can have many, and .txt always works." : `The name has no ending. The usual one is ${usual}.`, suggestedName: `${base || "file"}${usual}` };
  }
  if (kind.ext.includes(ext)) return { ...result, fit: "match", fitText: `The ending ${dot(ext)} fits.` };
  if (kind.also?.includes(ext)) return { ...result, fit: "match", fitText: kind.id === "text" ? `The ending ${dot(ext)} fits, because such files are plain text.` : `The ending ${dot(ext)} fits, because such files are built like this.` };
  const claimed = kindsOfExtension(ext)[0];
  if (claimed) return { ...result, fit: "mismatch", fitText: `The ending ${dot(ext)} stands for ${quoted(claimed)}, but the content is ${quoted(kind)}. The usual ending is ${usual}.` };
  return { ...result, fit: "unfamiliar", fitText: `This page does not know the ending ${dot(ext)}. For ${quoted(kind)} the usual one is ${usual}.` };
}

/** Bytes as "89 50 4E 47". */
export const hexBytes = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
/** The same bytes as letters, with a dot for everything that is not a plain character. */
export const asciiBytes = (bytes: Uint8Array) => Array.from(bytes, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
