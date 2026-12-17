/**
 * Logic for the Passport Photo Maker: the official sizes with their sources, where the frame goes for a head of the
 * right height, what the frame measures, and how photos are laid out on a sheet. All lengths are millimetres unless the
 * name says otherwise.
 * Keep this file free of React, the DOM and the network.
 */
import { clampRect, mapPoint, turnMatrix, type Matrix, type Rect, type Size, type Turn } from "./image-crop";

export const MM_PER_INCH = 25.4;
export const mmToPixels = (mm: number, dpi: number) => Math.max(1, Math.round((mm / MM_PER_INCH) * dpi));
const inch = (n: number) => n * MM_PER_INCH;

export interface Range {
  min: number;
  max: number;
}

export interface PhotoSize {
  id: string;
  /** Place and document, as the page that was read names them. */
  name: string;
  width: number;
  height: number;
  /** The page gives its numbers in inches, so the tool shows them that way. */
  inches?: boolean;
  /** From the chin to the top of the head. One number when the page gives no range. */
  head?: Range | { about: number };
  /** What the page counts as the top of the head. */
  headTop: string;
  /** Height of the eyes above the bottom edge. */
  eyes?: Range;
  /** Space between the top of the head and the top edge. */
  above?: Range;
  /** Smallest space between the chin and the bottom edge. */
  below?: number;
  /** Smallest print resolution the page asks for. */
  dpi?: number;
  /** Rules on the page that this tool cannot follow for the visitor, in plain words. */
  notes: string[];
  source: string;
  /** The day the page was read. */
  read: string;
}

const READ = "2026-12-17";
const share = (height: number, min: number, max: number): Range => ({ min: (height * min) / 100, max: (height * max) / 100 });

/**
 * Only places whose official page was opened and read on the date given. Do not add a size from memory or from another
 * website. Left out on purpose, because their pages rule out a photo made with this tool: Canada (a commercial
 * photographer must take it), France (a licensed professional or an approved booth must take it) and Taiwan (the size
 * of the image may not be changed before printing).
 */
export const PHOTO_SIZES: readonly PhotoSize[] = [
  {
    id: "at",
    name: "Austria: passport",
    width: 35,
    height: 45,
    head: { about: 30 },
    headTop: "top of the head",
    notes: ["The page says the head must fill about two thirds of the picture and the eyes must be at least 8 mm apart.", "It asks for smooth, glossy paper."],
    source: "https://www.oesterreich.gv.at/de/lexicon/P/Seite.991253",
    read: READ,
  },
  {
    id: "cn",
    name: "China: passport",
    width: 33,
    height: 48,
    head: { min: 28, max: 33 },
    headTop: "top of the head",
    above: { min: 3, max: 5 },
    below: 7,
    notes: ["The page asks for a print from a photo shop or on professional photo paper, and for a photo that was not altered.", "It is a notice of March 2019."],
    source: "https://us.china-embassy.gov.cn/lsfw/zj/hzlxz/201903/t20190309_5098803.htm",
    read: READ,
  },
  {
    id: "dk",
    name: "Denmark: passport",
    width: 35,
    height: 45,
    head: { min: 30, max: 36 },
    headTop: "top of the head",
    notes: [],
    source: "https://www.borger.dk/transport-trafik-rejser/Pas/Ansoeg-om-eller-forny-dansk-pas",
    read: READ,
  },
  {
    id: "hk",
    name: "Hong Kong: travel documents",
    width: 40,
    height: 50,
    head: { min: 32, max: 36 },
    headTop: "crown",
    notes: ["For an online application the page asks for a JPEG of up to 5 MB with at least 1,200 × 1,600 pixels from a camera."],
    source: "https://www.immd.gov.hk/eng/residents/immigration/traveldoc/photorequirements.html",
    read: READ,
  },
  {
    id: "it",
    name: "Italy: passport",
    width: 35,
    height: 45,
    head: share(45, 70, 80),
    headTop: "forehead",
    notes: ["The page says the face must fill 70 to 80% of the photo, from the chin to the forehead."],
    source: "https://www.poliziadistato.it/articolo/10301",
    read: READ,
  },
  {
    id: "nl",
    name: "Netherlands: passport, ID card, driving license (from 11 years)",
    width: 35,
    height: 45,
    head: { min: 26, max: 30 },
    headTop: "crown",
    dpi: 400,
    notes: ["Under 11 years the page allows a head of 19 to 30 mm.", "It asks for at least 400 dpi, so save at 600, on smooth photo paper of high quality."],
    source: "https://www.government.nl/topics/identification-documents/requirements-for-photos",
    read: READ,
  },
  {
    id: "pl",
    name: "Poland: ID card and passport",
    width: 35,
    height: 45,
    head: share(45, 70, 80),
    headTop: "top of the head",
    notes: ["The page says the face must fill 70 to 80% of the photo."],
    source: "https://www.gov.pl/web/gov/zdjecie-do-dowodu-lub-paszportu",
    read: READ,
  },
  {
    id: "kr",
    name: "South Korea: passport",
    width: 35,
    height: 45,
    head: { min: 32, max: 36 },
    headTop: "top of the head without the hair",
    dpi: 300,
    notes: ["The page refuses edited photos and prints on plain paper, and recommends 300 dpi on photo paper."],
    source: "https://www.passport.go.kr/home/kor/contents.do?menuPos=32",
    read: READ,
  },
  {
    id: "uk",
    name: "United Kingdom: passport, paper form",
    width: 35,
    height: 45,
    head: { min: 29, max: 34 },
    headTop: "crown",
    notes: ["The page asks for prints of a professional standard that are unaltered by computer software.", "For an online application, do not crop your photo: the page says that is done for you."],
    source: "https://www.gov.uk/photos-for-passports/photo-requirements",
    read: READ,
  },
  {
    id: "us",
    name: "United States: immigration forms (USCIS)",
    width: inch(2),
    height: inch(2),
    inches: true,
    head: { min: inch(1), max: inch(1.375) },
    headTop: "top of the hair",
    eyes: { min: inch(1.125), max: inch(1.375) },
    notes: ["These numbers are from the instructions for Form I-765, edition 08/21/25. The page for US passports could not be opened, so check it yourself for a passport."],
    source: "https://www.uscis.gov/sites/default/files/document/forms/i-765instr.pdf",
    read: READ,
  },
];

export const SIZE_RANGE = { min: 10, max: 150 } as const;

/** A size of the visitor's own, or a sentence that says what is wrong with it. */
export function customSize(width: number, height: number, unit: "mm" | "in"): PhotoSize | string {
  const [w, h] = unit === "in" ? [inch(width), inch(height)] : [width, height];
  const limits = unit === "in" ? "0.4 and 5.9 inches" : `${SIZE_RANGE.min} and ${SIZE_RANGE.max} mm`;
  // A hair of tolerance, because 0.4 inches are 10.16 mm and 5.9 inches 149.86 mm.
  if (![w, h].every((side) => side >= SIZE_RANGE.min && side <= SIZE_RANGE.max)) return `Type a width and a height between ${limits}.`;
  return { id: "custom", name: "Custom size", width: w, height: h, inches: unit === "in", headTop: "top of the head", notes: [], source: "", read: "" };
}

/** "31.2 mm", or "1.23 in" for pages that use inches. */
export function formatLength(mm: number, inches = false): string {
  return inches ? `${(mm / MM_PER_INCH).toFixed(2).replace(/\.?0+$/, "")} in` : `${mm.toFixed(1).replace(/\.0$/, "")} mm`;
}

export const formatRange = (range: Range, inches = false) => `${formatLength(range.min, inches).replace(/ .*/, "")} to ${formatLength(range.max, inches)}`;

/* ----------------------------------------------------------------------------------------------- */
/* The frame                                                                                        */
/* ----------------------------------------------------------------------------------------------- */

/** Heights in the picture, in its own pixels from the top. */
export interface Marks {
  top: number;
  eyes: number;
  chin: number;
}

const middle = (range: Range) => (range.min + range.max) / 2;
const headTarget = (head: NonNullable<PhotoSize["head"]>) => ("about" in head ? head.about : middle(head));

/**
 * The frame in which the marked head has the height the page asks for, around `centerX`. When the picture has too little
 * room for that, the frame is as large as the picture allows, and `measure` then shows the head as too tall.
 */
export function frameForHead(size: PhotoSize, marks: Marks, centerX: number, picture: Size): Rect {
  const ratio = size.width / size.height;
  const largest = Math.min(picture.height, picture.width / ratio);
  const headPixels = Math.max(1, marks.chin - marks.top);
  const height = Math.max(8, size.head ? Math.min(largest, (headPixels * size.height) / headTarget(size.head)) : largest);
  const perMm = height / size.height;
  const spare = height - headPixels;
  // Where the page gives no place for the head, two fifths of the free space go above it.
  let y = marks.top - spare * 0.4;
  if (size.eyes) y = marks.eyes + middle(size.eyes) * perMm - height;
  else if (size.above) y = marks.top - middle(size.above) * perMm;
  return keepRatio({ x: centerX - (height * ratio) / 2, y, width: height * ratio, height }, ratio, picture);
}

/** Whole pixels, inside the picture, and as close to the ratio as whole pixels allow. */
export function keepRatio(rect: Rect, ratio: number, picture: Size): Rect {
  let height = Math.max(1, Math.min(picture.height, Math.round(rect.height)));
  let width = Math.max(1, Math.round(height * ratio));
  if (width > picture.width) {
    width = picture.width;
    height = Math.max(1, Math.min(picture.height, Math.round(width / ratio)));
  }
  return clampRect({ x: Math.round(rect.x), y: Math.round(rect.y), width, height }, picture);
}

/** Makes the frame larger or smaller around its middle. `by` is in pixels of its height. */
export function growFrame(frame: Rect, by: number, ratio: number, picture: Size): Rect {
  const height = Math.max(24, frame.height + by);
  return keepRatio({ x: frame.x + (frame.width - height * ratio) / 2, y: frame.y + (frame.height - height) / 2, width: height * ratio, height }, ratio, picture);
}

/** From the turned picture back to the photo as it was opened. */
function backMatrix([a, b, c, d, e, f]: Matrix): Matrix {
  const k = 1 / (a * d - b * c);
  return [d * k, -b * k, -c * k, a * k, (c * f - d * e) * k, (b * e - a * f) * k];
}

/** Where a spot of the photo goes when the photo is turned another way. */
export function movePoint(photo: Size, from: Turn, to: Turn, point: { x: number; y: number }): { x: number; y: number } {
  const onPhoto = mapPoint(backMatrix(turnMatrix(photo, from)), point.x, point.y);
  return mapPoint(turnMatrix(photo, to), onPhoto.x, onPhoto.y);
}

/** False when a corner of the frame is in the empty space beside a tilted photo. */
export function insidePhoto(frame: Rect, photo: Size, turn: Turn): boolean {
  const back = backMatrix(turnMatrix(photo, turn));
  return [frame.x, frame.x + frame.width].every((x) =>
    [frame.y, frame.y + frame.height].every((y) => {
      const p = mapPoint(back, x, y);
      return p.x >= -1 && p.y >= -1 && p.x <= photo.width + 1 && p.y <= photo.height + 1;
    }),
  );
}

export interface Measure {
  label: string;
  value: number;
  /** What the page asks for, or null for a size of the visitor's own. */
  asked: string;
  /** Null when the page gives only an approximate number. */
  ok: boolean | null;
}

/** What the marks measure on the printed photo, next to what the page asks for. Nothing for a size without numbers. */
export function measure(size: PhotoSize, marks: Marks, frame: Rect): Measure[] {
  const mm = (pixels: number) => (pixels * size.height) / frame.height;
  const list: Measure[] = [];
  const inside = (value: number, range: Range) => value >= range.min - 0.05 && value <= range.max + 0.05;
  if (size.head) {
    const value = mm(marks.chin - marks.top);
    const about = "about" in size.head;
    list.push({
      label: `Head, from the chin to the ${size.headTop}`,
      value,
      asked: "about" in size.head ? `about ${formatLength(size.head.about, size.inches)}` : formatRange(size.head, size.inches),
      ok: about ? null : inside(value, size.head as Range),
    });
  }
  if (size.eyes) {
    const value = mm(frame.y + frame.height - marks.eyes);
    list.push({ label: "Eyes, above the bottom edge", value, asked: formatRange(size.eyes, size.inches), ok: inside(value, size.eyes) });
  }
  if (size.above) {
    const value = mm(marks.top - frame.y);
    list.push({ label: "Space above the head", value, asked: formatRange(size.above, size.inches), ok: inside(value, size.above) });
  }
  if (size.below !== undefined) {
    const value = mm(frame.y + frame.height - marks.chin);
    list.push({ label: "Space below the chin", value, asked: `at least ${formatLength(size.below, size.inches)}`, ok: value >= size.below - 0.05 });
  }
  return list;
}

/* ----------------------------------------------------------------------------------------------- */
/* The print sheet                                                                                  */
/* ----------------------------------------------------------------------------------------------- */

export interface Sheet extends Size {
  id: "10x15" | "a4" | "letter";
  name: string;
}

export const SHEETS: readonly Sheet[] = [
  { id: "10x15", name: "10 × 15 cm", width: 100, height: 150 },
  { id: "a4", name: "A4", width: 210, height: 297 },
  { id: "letter", name: "Letter", width: inch(8.5), height: inch(11) },
];

/** Free edge of the sheet, space between photos, and how long and how far from the photo a cutting mark is. */
export const SHEET_RULES = { margin: 4, gap: 3, mark: 1.2, offset: 0.2 } as const;

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SheetLayout extends Size {
  columns: number;
  rows: number;
  /** Top left corners of the photos. */
  photos: { x: number; y: number }[];
  marks: Line[];
}

/** How many photos fit on the sheet, upright or lying, whichever holds more. */
export function sheetLayout(photo: Size, sheet: Size, wanted = Infinity): SheetLayout | null {
  const { margin, gap, mark, offset } = SHEET_RULES;
  const count = (room: number, side: number) => Math.max(0, Math.floor((room - 2 * margin + gap) / (side + gap) + 1e-9));
  const options = [sheet, { width: sheet.height, height: sheet.width }].map((s) => ({ ...s, columns: count(s.width, photo.width), rows: count(s.height, photo.height) }));
  const [upright, lying] = options as [(typeof options)[number], (typeof options)[number]];
  const best = lying.columns * lying.rows > upright.columns * upright.rows ? lying : upright;
  const fitting = best.columns * best.rows;
  if (fitting === 0) return null;
  const total = Math.max(1, Math.min(fitting, Math.floor(wanted) || 1));
  const columns = Math.min(best.columns, total);
  const rows = Math.ceil(total / best.columns);
  const left = (best.width - columns * photo.width - (columns - 1) * gap) / 2;
  const top = (best.height - rows * photo.height - (rows - 1) * gap) / 2;
  const photos = Array.from({ length: total }, (_, i) => ({ x: left + (i % best.columns) * (photo.width + gap), y: top + Math.floor(i / best.columns) * (photo.height + gap) }));
  const marks = photos.flatMap(({ x, y }) => {
    const [r, b] = [x + photo.width, y + photo.height];
    return [x, r].flatMap((at) => [
      { x1: at, y1: y - offset - mark, x2: at, y2: y - offset },
      { x1: at, y1: b + offset, x2: at, y2: b + offset + mark },
    ]).concat([y, b].flatMap((at) => [
      { x1: x - offset - mark, y1: at, x2: x - offset, y2: at },
      { x1: r + offset, y1: at, x2: r + offset + mark, y2: at },
    ]));
  });
  return { width: best.width, height: best.height, columns, rows, photos, marks };
}
