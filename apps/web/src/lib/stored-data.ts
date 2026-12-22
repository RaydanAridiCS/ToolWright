import { CURRENCY_CODES } from "@toolwright/core/currency";
import { z } from "zod";

/**
 * Everything this site stores in the visitor's browser. /your-data, /privacy, the export and the import all read this
 * list, and apps/web/tests/stored-data.test.ts fails when the source stores something that is not on it.
 */

const toolList = z.array(z.string().max(80)).max(1000);
const text = z.string().max(2000);
const party = z.object({ name: text, address: text, taxId: text });

/** The invoice as `serializeInvoiceJson` writes it (packages/core/src/invoice-generator.ts). A test compares the two. */
const invoiceDraft = z.object({
  schema: z.literal("toolwright-invoice-v1"),
  data: z.object({
    invoiceNumber: text,
    issueDate: text,
    dueDate: text,
    pageSize: z.enum(["A4", "Letter"]),
    currency: z.object({ symbol: z.string().max(10), position: z.enum(["prefix", "suffix"]), decimals: z.union([z.literal(0), z.literal(2)]) }),
    seller: party,
    buyer: party,
    items: z.array(z.object({ id: text, description: text, quantity: text, unitPrice: text, taxRate: text })).max(100),
    discount: z.object({ mode: z.enum(["percent", "fixed"]), value: text }),
    paymentDetails: text,
    notes: text,
  }),
});

const cvLine = z.string().max(300);
const cvText = z.string().max(3000);
const cvHead = { title: cvLine, shown: z.boolean() };
const cvId = z.number().int();
const cvWords = { ...cvHead, text: cvText };
const cvEntries = { ...cvHead, entries: z.array(z.object({ id: cvId, title: cvLine, place: cvLine, from: cvLine, to: cvLine, text: cvText })).max(20) };
const cvPairs = { ...cvHead, pairs: z.array(z.object({ id: cvId, name: cvLine, value: cvLine })).max(20) };

/** The CV as `serializeCv` writes it (packages/core/src/cv.ts). A test compares the two. */
const cvDraft = z.object({
  schema: z.literal("toolwright-cv-v1"),
  data: z.object({
    name: cvLine,
    role: cvLine,
    pageSize: z.enum(["A4", "Letter"]),
    layout: z.enum(["modern", "classic"]),
    direction: z.enum(["auto", "ltr", "rtl"]),
    sections: z
      .array(
        z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("contact"), ...cvHead, email: cvLine, phone: cvLine, address: cvLine }),
          z.object({ kind: z.enum(["summary", "skills"]), ...cvWords }),
          z.object({ kind: z.enum(["work", "education"]), ...cvEntries }),
          z.object({ kind: z.enum(["languages", "links"]), ...cvPairs }),
        ]),
      )
      .max(7),
  }),
});

export const VALUE_SCHEMAS = {
  theme: z.enum(["light", "dark", "system"]),
  favorites: toolList,
  recents: toolList,
  currency: z.enum(CURRENCY_CODES),
  boardCode: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  invoiceDraft,
  cvDraft,
} as const;

export type ValueId = keyof typeof VALUE_SCHEMAS;
export type Values = { [K in ValueId]?: z.infer<(typeof VALUE_SCHEMAS)[K]> };
export type FilesId = "offline" | "languages";

interface Item {
  name: string;
  /** What it is for, in one or two sentences. Also the text on /privacy. */
  purpose: string;
  /** Said when deleting has an effect that is not obvious. */
  onDelete?: string;
}

export interface ValueItem extends Item {
  id: ValueId;
  /** Its name in localStorage. */
  key: string;
  /** How the value is written there. */
  format: "text" | "json";
  /** Said next to the tick box when the item is private. Such an item is not ticked to begin with. */
  inFile?: string;
}

export interface FilesItem extends Item {
  id: FilesId;
  /** Start of the names in Cache Storage, or the name of the database. These are never exported. */
  key: string;
}

export const VALUE_ITEMS: readonly ValueItem[] = [
  { id: "theme", key: "tw-theme", format: "text", name: "Theme", purpose: "Your choice of light, dark or the same as your system." },
  { id: "favorites", key: "tw-favorites", format: "json", name: "Favorite tools", purpose: "The tools you marked as favorites." },
  { id: "recents", key: "tw-recents", format: "json", name: "Recently used tools", purpose: "The last tools you opened, 8 at most." },
  { id: "currency", key: "tw-currency", format: "text", name: "Currency", purpose: "The currency you chose in a money calculator, so that the others start with it." },
  {
    id: "boardCode",
    key: "tw-token",
    format: "text",
    name: "Request board code",
    purpose: "A random code, made when you open the request board. The board uses it to count your votes and to show which are yours.",
    onDelete: "Without this code you can no longer take back votes you gave earlier.",
    inFile: "Anyone who has this code can vote as you and take your votes back.",
  },
  {
    id: "invoiceDraft",
    key: "tw-invoice-draft",
    format: "json",
    name: "Invoice draft",
    purpose: "Your invoice from the Invoice Generator, only while “Remember draft in this browser” is on. It is off to begin with.",
    inFile: "Holds the names, addresses and amounts in your invoice.",
  },
  {
    id: "cvDraft",
    key: "tw-cv-draft",
    format: "json",
    name: "CV draft",
    purpose: "Your CV from the CV Maker, only while “Keep a draft in this browser” is on. It is off to begin with.",
    inFile: "Holds your name, contact details and work history.",
  },
];

export const FILES_ITEMS: readonly FilesItem[] = [
  {
    id: "offline",
    key: "toolwright-",
    name: "Pages saved for offline use",
    purpose: "Tool pages you opened and this site’s own files, so that tools work without a connection.",
    onDelete: "The site saves them again when you open its pages.",
  },
  {
    id: "languages",
    key: "keyval-store",
    name: "Text recognition languages",
    purpose: "Language files from this site, saved when you first read text from a picture or a scan.",
    onDelete: "The site loads them again the next time you read text from a picture or a scan.",
  },
];

export const valueItem = (id: ValueId): ValueItem => VALUE_ITEMS.find((item) => item.id === id)!;

/** Reads a stored text. Null when it is not in the form this site writes. */
export function parseStored(id: ValueId, raw: string): Values[ValueId] | null {
  let value: unknown = raw;
  if (valueItem(id).format === "json") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const result = VALUE_SCHEMAS[id].safeParse(value);
  return result.success ? result.data : null;
}

/** Writes a value the way the rest of the site does. */
export function formatStored(id: ValueId, value: NonNullable<Values[ValueId]>): string {
  if (valueItem(id).format === "text") return String(value);
  return id === "invoiceDraft" || id === "cvDraft" ? `${JSON.stringify(value, null, 2)}\n` : JSON.stringify(value);
}

const APP = "toolwright";
const VERSION = 1;
/** Larger than the largest invoice draft and the largest CV draft that the site can make, together. */
export const MAX_FILE_MB = 4;
const MAX_RECENTS = 8;

export function buildDataFile(values: Values): string {
  return `${JSON.stringify({ app: APP, version: VERSION, items: values }, null, 2)}\n`;
}

export type DataFile = { ok: true; values: Values; unknownTools: number } | { ok: false; message: string };

const NOT_OURS = "This file was not made by “Save to a file” on this page.";

/** Reads a file from "Save to a file". It is untrusted: one bad item refuses the whole file, and other keys are dropped. */
export function readDataFile(content: string, knownTools: ReadonlySet<string>): DataFile {
  if (content.length > MAX_FILE_MB * 1024 * 1024) return { ok: false, message: `This file is larger than ${MAX_FILE_MB} MB.` };
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.replace(/^\ufeff/, ""));
  } catch {
    return { ok: false, message: NOT_OURS };
  }
  const envelope = z.object({ app: z.literal(APP), version: z.number().int().positive(), items: z.looseObject({}) }).safeParse(parsed);
  if (!envelope.success) return { ok: false, message: NOT_OURS };
  if (envelope.data.version > VERSION) return { ok: false, message: "This file was made by a newer version of this page. Reload the page and try again." };

  const items = envelope.data.items as Record<string, unknown>;
  const values: Values = {};
  let unknownTools = 0;
  for (const { id, name } of VALUE_ITEMS) {
    if (!Object.hasOwn(items, id)) continue;
    const result = VALUE_SCHEMAS[id].safeParse(items[id]);
    if (!result.success) return { ok: false, message: `“${name}” in this file is damaged or was changed, so nothing was taken from the file.` };
    if (id === "favorites" || id === "recents") {
      const all = [...new Set(result.data as string[])];
      const known = all.filter((slug) => knownTools.has(slug));
      unknownTools += all.length - known.length;
      if (known.length > 0) values[id] = id === "recents" ? known.slice(0, MAX_RECENTS) : known;
    } else Object.assign(values, { [id]: result.data });
  }
  if (Object.keys(values).length === 0) return { ok: false, message: "There is nothing in this file that this site can use." };
  return { ok: true, values, unknownTools };
}

/**
 * What has to be written to bring the file's values in. "add" joins the lists of tools and fills in what is missing
 * here; "replace" takes everything in the file. An item that is not in the file stays as it is.
 */
export function combine(current: Values, incoming: Values, mode: "add" | "replace"): Values {
  if (mode === "replace") return { ...incoming };
  const result: Values = {};
  for (const id of ["theme", "currency", "boardCode", "invoiceDraft", "cvDraft"] as const) {
    if (incoming[id] !== undefined && current[id] === undefined) Object.assign(result, { [id]: incoming[id] });
  }
  for (const id of ["favorites", "recents"] as const) {
    const here = current[id] ?? [];
    const more = (incoming[id] ?? []).filter((slug) => !here.includes(slug));
    const joined = id === "recents" ? [...here, ...more].slice(0, MAX_RECENTS) : [...here, ...more];
    if (joined.length > here.length) result[id] = joined;
  }
  return result;
}
