/**
 * The file types Toolwright can tell apart, and the bytes at the start of a file that give them away. The home page box
 * and the File Type Checker share this. Types that need more than the start of a file are refined in file-type.ts.
 */
export type FileGroup = "image" | "audio" | "video" | "document" | "archive" | "font" | "program" | "script" | "data" | "text";

export interface FileKind {
  id: string;
  name: string;
  group: FileGroup;
  /** Usual endings, the best one first. */
  ext: readonly string[];
  /** Endings of files that are built the same way, such as .cbz for a ZIP archive. */
  also?: readonly string[];
}

const words = (text: string) => text.split(" ");
const kind = (group: FileGroup, id: string, name: string, ext: string, also = ""): FileKind => ({ id, name, group, ext: words(ext), ...(also ? { also: words(also) } : {}) });

const LIST: readonly FileKind[] = [
  kind("image", "png", "PNG image", "png", "apng"),
  kind("image", "jpeg", "JPEG image", "jpg jpeg jpe jfif"),
  kind("image", "gif", "GIF image", "gif"),
  kind("image", "webp", "WebP image", "webp"),
  kind("image", "avif", "AVIF image", "avif"),
  kind("image", "heic", "HEIC photo", "heic heif hif"),
  kind("image", "bmp", "BMP image", "bmp dib"),
  kind("image", "tiff", "TIFF image", "tif tiff", "dng nef cr2 arw pef sr2"),
  kind("image", "ico", "Icon", "ico"),
  kind("image", "jxl", "JPEG XL image", "jxl"),
  kind("image", "jp2", "JPEG 2000 image", "jp2 j2k jpf jpx"),
  kind("image", "cr3", "Canon CR3 photo", "cr3"),
  kind("image", "psd", "Photoshop file", "psd psb"),
  kind("image", "svg", "SVG image", "svg"),

  kind("audio", "mp3", "MP3 audio", "mp3"),
  kind("audio", "wav", "WAV audio", "wav wave"),
  kind("audio", "flac", "FLAC audio", "flac"),
  kind("audio", "ogg", "Ogg audio", "ogg oga", "spx"),
  kind("audio", "opus", "Opus audio", "opus ogg"),
  kind("audio", "m4a", "M4A audio", "m4a m4b", "mp4 m4r"),
  kind("audio", "aac", "AAC audio", "aac"),
  kind("audio", "aiff", "AIFF audio", "aiff aif aifc"),
  kind("audio", "midi", "MIDI music", "mid midi"),
  kind("audio", "amr", "AMR voice recording", "amr"),

  kind("video", "mp4", "MP4 video", "mp4 m4v", "m4a m4b mov f4v"),
  kind("video", "mov", "QuickTime video", "mov qt"),
  kind("video", "3gp", "3GP video", "3gp 3g2"),
  kind("video", "webm", "WebM video", "webm", "weba"),
  kind("video", "mkv", "Matroska video", "mkv", "mka mks mk3d"),
  kind("video", "avi", "AVI video", "avi"),
  kind("video", "ogv", "Ogg video", "ogv ogg"),
  kind("video", "flv", "Flash video", "flv"),
  kind("video", "mpeg", "MPEG video", "mpg mpeg vob"),
  kind("video", "ts", "MPEG transport stream", "ts", "tp"),
  kind("video", "asf", "Windows Media file", "wmv wma asf"),

  kind("document", "pdf", "PDF document", "pdf", "ai"),
  kind("document", "docx", "Word document", "docx dotx"),
  kind("document", "docm", "Word document with macros", "docm dotm"),
  kind("document", "doc", "Word document, old format", "doc dot"),
  kind("document", "xlsx", "Excel workbook", "xlsx xltx"),
  kind("document", "xlsm", "Excel workbook with macros", "xlsm xltm xlam"),
  kind("document", "xlsb", "Excel binary workbook", "xlsb"),
  kind("document", "xls", "Excel workbook, old format", "xls xlt"),
  kind("document", "pptx", "PowerPoint presentation", "pptx ppsx potx"),
  kind("document", "pptm", "PowerPoint presentation with macros", "pptm ppsm potm ppam"),
  kind("document", "ppt", "PowerPoint presentation, old format", "ppt pps pot"),
  kind("document", "office-locked", "Office file with a password", "docx xlsx pptx", "docm xlsm pptm xlsb"),
  kind("document", "odt", "OpenDocument text", "odt ott"),
  kind("document", "ods", "OpenDocument spreadsheet", "ods ots"),
  kind("document", "odp", "OpenDocument presentation", "odp otp"),
  kind("document", "iwork", "Pages, Numbers or Keynote file", "pages numbers key"),
  kind("document", "rtf", "Rich text document", "rtf", "doc"),
  kind("document", "epub", "EPUB book", "epub"),
  kind("document", "mobi", "Mobipocket or Kindle book", "mobi azw azw3 prc"),
  kind("document", "ps", "PostScript document", "ps eps", "ai"),
  kind("document", "djvu", "DjVu document", "djvu djv"),
  kind("document", "msg", "Outlook message", "msg"),
  kind("document", "ole", "Old Office or Windows file", "doc xls ppt msg", "msi vsd pub mpp thumbs db"),

  kind("archive", "zip", "ZIP archive", "zip", "cbz kmz xpi whl aab war ear 3mf usdz sketch fig nupkg vsix vsdx xps oxps"),
  kind("archive", "rar", "RAR archive", "rar", "cbr"),
  kind("archive", "7z", "7-Zip archive", "7z", "cb7"),
  kind("archive", "gz", "GZIP file", "gz tgz", "svgz emz"),
  kind("archive", "tar", "TAR archive", "tar", "cbt"),
  kind("archive", "bz2", "BZIP2 file", "bz2 tbz2 tbz"),
  kind("archive", "xz", "XZ file", "xz txz"),
  kind("archive", "zst", "Zstandard file", "zst tzst"),
  kind("archive", "cab", "Windows cabinet", "cab"),
  kind("archive", "iso", "Disc image", "iso", "img"),
  kind("archive", "twenc", "File encrypted with Toolwright", "enc"),

  kind("font", "ttf", "TrueType font", "ttf", "otf"),
  kind("font", "otf", "OpenType font", "otf", "ttf"),
  kind("font", "ttc", "Font collection", "ttc otc"),
  kind("font", "woff", "WOFF web font", "woff"),
  kind("font", "woff2", "WOFF2 web font", "woff2"),

  kind("program", "exe", "Windows program", "exe scr com pif", "sys efi cpl"),
  kind("program", "dll", "Windows program library", "dll ocx cpl sys ax drv", "exe node pyd"),
  kind("program", "dos", "DOS or old Windows program", "exe com", "dll drv sys"),
  kind("program", "msi", "Windows installer", "msi msp"),
  kind("program", "msix", "Windows app package", "msix appx msixbundle appxbundle"),
  kind("program", "lnk", "Windows shortcut", "lnk"),
  kind("program", "chm", "Windows help file", "chm"),
  kind("program", "elf", "Linux program", "elf", "so o bin run ko appimage axf"),
  kind("program", "macho", "macOS program", "macho", "dylib bundle o"),
  kind("program", "dmg", "macOS disk image", "dmg"),
  kind("program", "deb", "Debian or Ubuntu package", "deb", "udeb ipk"),
  kind("program", "rpm", "RPM package", "rpm"),
  kind("program", "apk", "Android app", "apk", "xapk"),
  kind("program", "ipa", "iPhone or iPad app", "ipa"),
  kind("program", "jar", "Java program", "jar", "war ear"),
  kind("program", "class", "Compiled Java class", "class"),
  kind("program", "wasm", "WebAssembly module", "wasm"),
  kind("program", "crx", "Chrome extension", "crx"),

  kind("script", "script", "Script", "sh", "bash zsh py pl rb js mjs php command run ksh fish lua tcl awk r"),

  kind("data", "sqlite", "SQLite database", "sqlite db sqlite3", "db3 s3db gpkg"),
  kind("data", "xml", "XML data", "xml", "xsd xsl xslt rss atom gpx kml plist rels resx csproj xaml dae collada musicxml wsdl"),
  kind("data", "html", "HTML page", "html htm", "xhtml mht hta vue"),
  kind("text", "text", "Plain text", "txt", "csv tsv json jsonl ndjson md markdown mdx log ini cfg conf env yaml yml toml css scss sass less js mjs cjs jsx ts tsx vue svelte sql py rb php pl lua go rs java kt swift c h cpp hpp cs sh bash zsh ps1 bat cmd vbs tex bib srt vtt ics vcf eml asc pem crt cer csr key pub sig sha256 md5 diff patch gitignore dockerfile properties gradle geojson webmanifest map htaccess reg url desktop text nfo me svg html htm xml po pot ass ssa lrc m3u m3u8 cue gcode obj stl ply step stp iges dxf"),
];

export const FILE_KINDS: Readonly<Record<string, FileKind>> = Object.fromEntries(LIST.map((k) => [k.id, k]));
export const fileKind = (id: string): FileKind => FILE_KINDS[id]!;

/** The types an ending stands for. */
export const kindsOfExtension = (ext: string): FileKind[] => LIST.filter((k) => k.ext.includes(ext));

// ---------------------------------------------------------------------------------------------------------------

const at = (bytes: Uint8Array, offset: number, pattern: string | readonly number[]): boolean => {
  if (offset + pattern.length > bytes.length) return false;
  for (let i = 0; i < pattern.length; i++) if (bytes[offset + i] !== (typeof pattern === "string" ? pattern.charCodeAt(i) : pattern[i])) return false;
  return true;
};
const latin = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, Math.min(to, bytes.length)));

/** Plain signatures: type, bytes, and where they stand when not at the start. */
const SIGNATURES: readonly [id: string, pattern: string | readonly number[], offset?: number][] = [
  ["png", [0x89, 0x50, 0x4e, 0x47]],
  ["jpeg", [0xff, 0xd8, 0xff]],
  ["gif", "GIF8"],
  ["tiff", [0x49, 0x49, 0x2a, 0]],
  ["tiff", [0x4d, 0x4d, 0, 0x2a]],
  ["jxl", [0, 0, 0, 12, 0x4a, 0x58, 0x4c, 0x20]],
  ["jxl", [0xff, 0x0a]],
  ["jp2", [0, 0, 0, 12, 0x6a, 0x50, 0x20, 0x20]],
  ["jp2", [0xff, 0x4f, 0xff, 0x51]],
  ["psd", "8BPS"],
  ["mp3", "ID3"],
  ["flac", "fLaC"],
  ["midi", "MThd"],
  ["amr", "#!AMR"],
  ["flv", [0x46, 0x4c, 0x56, 1]],
  ["mpeg", [0, 0, 1, 0xba]],
  ["mpeg", [0, 0, 1, 0xb3]],
  ["asf", [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11]],
  ["pdf", "%PDF"],
  ["rtf", "{\\rtf"],
  ["ps", "%!PS"],
  ["ps", [0xc5, 0xd0, 0xd3, 0xc6]],
  ["djvu", "AT&TFORM"],
  ["mobi", "BOOKMOBI", 60],
  ["ole", [0xd0, 0xcf, 0x11, 0xe0]],
  ["zip", [0x50, 0x4b, 3, 4]],
  ["zip", [0x50, 0x4b, 5, 6]],
  ["zip", [0x50, 0x4b, 7, 8]],
  ["rar", "Rar!\x1a\x07"],
  ["7z", [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]],
  ["gz", [0x1f, 0x8b, 8]],
  ["tar", "ustar", 257],
  ["bz2", "BZh"],
  ["xz", [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0]],
  ["zst", [0x28, 0xb5, 0x2f, 0xfd]],
  ["cab", "MSCF\0\0\0\0"],
  ["iso", "CD001", 32_769],
  ["twenc", "TWENC"],
  ["otf", "OTTO"],
  ["ttc", "ttcf"],
  ["woff", "wOFF"],
  ["woff2", "wOF2"],
  ["exe", "MZ"],
  ["lnk", [0x4c, 0, 0, 0, 1, 0x14, 2, 0]],
  ["chm", "ITSF"],
  ["elf", [0x7f, 0x45, 0x4c, 0x46]],
  ["macho", [0xcf, 0xfa, 0xed, 0xfe]],
  ["macho", [0xce, 0xfa, 0xed, 0xfe]],
  ["macho", [0xfe, 0xed, 0xfa, 0xce]],
  ["macho", [0xfe, 0xed, 0xfa, 0xcf]],
  ["deb", "!<arch>\ndebian"],
  ["rpm", [0xed, 0xab, 0xee, 0xdb]],
  ["wasm", [0, 0x61, 0x73, 0x6d]],
  ["crx", "Cr24"],
  ["sqlite", "SQLite format 3\0"],
];

/** MP4 and its relatives name themselves in the "ftyp" box: first the main brand, then the ones it also follows. */
function fromBrands(bytes: Uint8Array): string | null {
  if (!at(bytes, 4, "ftyp")) return /^(?:moov|wide|mdat)$/.test(latin(bytes, 4, 8)) ? "mov" : null;
  const size = Math.min(bytes.length, Math.max(16, (bytes[2]! << 8) | bytes[3]!), 256);
  const brands = [latin(bytes, 8, 12)];
  for (let i = 16; i + 4 <= size; i += 4) brands.push(latin(bytes, i, i + 4));
  // "mif1" and "msf1" only say that it is a picture of this family, so the other brands decide.
  for (const brand of [...brands.filter((b) => !/^m[is]f1$/.test(b)), ...brands]) {
    if (/^avi[fs]$/.test(brand)) return "avif";
    if (/^(?:he[iv][cxms]|m[is]f1)$/.test(brand)) return "heic";
    if (brand === "crx ") return "cr3";
    if (brand === "qt  ") return "mov";
    if (/^M4[AB] $/.test(brand)) return "m4a";
    if (/^3g[p2]/.test(brand)) return "3gp";
    if (/^(?:isom|iso\d|mp4\d|avc1|dash|M4V |MSNV|f4v |cmf[c2])$/.test(brand)) return "mp4";
  }
  return null;
}

const RATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const RATES_LOW = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/** Length of the MP3 frame at an offset, or 0. */
function mp3Frame(b: Uint8Array, i: number): number {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1]! & 0xe0) !== 0xe0) return 0;
  const version = (b[i + 1]! >> 3) & 3;
  const layer = (b[i + 1]! >> 1) & 3;
  const rate = b[i + 2]! >> 4;
  const sample = (b[i + 2]! >> 2) & 3;
  if (version === 1 || layer !== 1 || rate === 0 || rate === 15 || sample === 3) return 0;
  const hz = [44_100, 48_000, 32_000][sample]! / (version === 3 ? 1 : version === 2 ? 2 : 4);
  return Math.floor(((version === 3 ? 144_000 * RATES[rate]! : 72_000 * RATES_LOW[rate]!)) / hz) + ((b[i + 2]! >> 1) & 1);
}
const aacFrame = (b: Uint8Array, i: number) => (i + 6 <= b.length && b[i] === 0xff && (b[i + 1]! & 0xf6) === 0xf0 ? ((b[i + 3]! & 3) << 11) | (b[i + 4]! << 3) | (b[i + 5]! >> 5) : 0);

/**
 * The type that the start of a file gives away, or null. Pass 4 KB or more for the best answer. Files built on ZIP
 * come back as "zip", old Office files as "ole", and Windows programs of every kind as "exe".
 */
export function sniffFileKind(head: Uint8Array): FileKind | null {
  const id = sniffId(head);
  return id ? fileKind(id) : null;
}

function sniffId(b: Uint8Array): string | null {
  if (b.length < 2) return null;
  if (at(b, 0, "RIFF") || at(b, 0, "RF64")) return { "WAVE": "wav", "AVI ": "avi", "WEBP": "webp" }[latin(b, 8, 12)] ?? null;
  if (at(b, 0, "FORM")) return /^AIF[FC]$/.test(latin(b, 8, 12)) ? "aiff" : null;
  if (at(b, 0, "OggS")) {
    const codec = latin(b, 28, 64);
    return codec.startsWith("OpusHead") ? "opus" : codec.includes("theora") ? "ogv" : /vorbis|Speex|FLAC/.test(codec) ? "ogg" : null;
  }
  if (at(b, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
    const type = /\x42\x82.(webm|matroska)/.exec(latin(b, 0, 80))?.[1];
    return type ? (type === "webm" ? "webm" : "mkv") : null;
  }
  // The same four bytes start a program for several Macs and a Java class; the next number tells them apart.
  if (at(b, 0, [0xca, 0xfe, 0xba, 0xbe])) return b.length >= 8 && b[4] === 0 && b[5] === 0 && b[6] === 0 && b[7]! < 43 ? "macho" : "class";
  // Short signatures need a second look at what follows.
  if (at(b, 0, "BM")) return b.length < 18 || (b[14]! >= 12 && b[14]! <= 124 && b[15] === 0 && b[6] === 0 && b[7] === 0) ? "bmp" : null;
  if (at(b, 0, [0, 0, 1, 0])) return b.length >= 10 && b[4]! > 0 && b[5] === 0 && b[9] === 0 ? "ico" : null;
  if (at(b, 0, [0, 1, 0, 0]) || at(b, 0, "true")) return b.length >= 20 && b[4] === 0 && b[5]! > 0 && b[5]! < 100 && /^[\w /]{4}$/.test(latin(b, 12, 16)) ? "ttf" : null;
  if (at(b, 0, "BZh") && !(b[3]! >= 49 && b[3]! <= 57)) return null;
  for (const [id, pattern, offset = 0] of SIGNATURES) if (at(b, offset, pattern)) return id;
  const brand = fromBrands(b);
  if (brand) return brand;
  for (const [id, frame] of [["mp3", mp3Frame], ["aac", aacFrame]] as const) {
    const length = frame(b, 0);
    if (length > 6 && frame(b, length) > 6) return id;
  }
  if (b[0] === 0x47 && b[188] === 0x47 && b[376] === 0x47) return "ts";
  return null;
}

const u16 = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);

/**
 * What a file built as a ZIP really is, from the names of its entries and its first bytes: an Office or OpenDocument
 * file, an e-book, an app or a plain archive ("zip"). `macros` is true for a document that contains macros.
 */
export function kindOfZipEntries(names: readonly string[], head: Uint8Array): { id: string; macros?: boolean } {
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
  return { id: "zip" };
}
