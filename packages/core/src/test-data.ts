/**
 * Test Data Generator: made-up rows from a list of columns, as JSON, CSV or SQL. The same columns and the same seed give
 * the same rows in every browser. Not for passwords, keys or tokens: whoever knows the seed knows every value.
 *
 * Why lists of our own: @faker-js/faker 10.6.0 (MIT, looked at on 2026-12-22) is 2.9 MB unpacked and covers far more than
 * the types here. The lists below are about 2 kB, so there is nothing that has to be loaded later.
 */
import { writeCsvParts } from "./csv-table";
import { uuidV4 } from "./ids";
import { seededRandom } from "./svg-shapes";

export const TEST_DATA_LIMITS = { rows: 100_000, columns: 40, nameLength: 60, choices: 100, choiceLength: 200, words: 200, decimals: 6 } as const;

export type ColumnType = "row" | "name" | "email" | "phone" | "address" | "date" | "number" | "choice" | "text" | "uuid" | "boolean";
export interface DataColumn {
  name: string;
  type: ColumnType;
  /** Which part: of a name "full", "first" or "last"; of an address "full", "street", "city" or "code"; of a date "date" or "time". */
  part?: string;
  /** Numbers for a number, and dates (2026-12-31) for a date. */
  from?: string;
  to?: string;
  decimals?: number;
  /** For a choice. */
  choices?: string[];
  /** Most words of a text. */
  words?: number;
  /** Most characters of a text, a name, an email or an address. */
  longest?: number;
  /** Share of empty values, 0 to 100. */
  empty?: number;
}
export type DataValue = string | number | boolean | null;

export const COLUMN_TYPES: readonly { value: ColumnType; label: string; parts?: readonly { value: string; label: string }[] }[] = [
  { value: "row", label: "Row number" },
  { value: "name", label: "Name", parts: [{ value: "full", label: "Full name" }, { value: "first", label: "First name" }, { value: "last", label: "Last name" }] },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "address", label: "Address", parts: [{ value: "full", label: "Whole address" }, { value: "street", label: "Street" }, { value: "city", label: "City" }, { value: "code", label: "Postal code" }] },
  { value: "date", label: "Date", parts: [{ value: "date", label: "Date" }, { value: "time", label: "Date and time" }] },
  { value: "number", label: "Number" },
  { value: "choice", label: "Choice from a list" },
  { value: "text", label: "Text" },
  { value: "uuid", label: "UUID" },
  { value: "boolean", label: "Yes or no" },
];

/* ----------------------------------------------------------------------------------------------- */
/* Lists                                                                                            */
/* ----------------------------------------------------------------------------------------------- */

// Common names from several languages. Some have accents, a quote or a space, because those break badly written imports.
const FIRST = "Ada Ali Amir Ana Anna Ben Björn Carla Chen Clara Daniel Dina Elena Emil Emma Farah Felix Grace Hana Hugo Ida Igor Ines Ivan Jack Jana José Julia Kai Karim Lara Layla Leo Lina Lucas Maja Marco Maria Maya Mei Milan Mona Nadia Nils Noah Nora Olga Omar Oscar Paula Priya Ravi Rosa Sami Sara Sofia Tariq Tom Vera Yara Zoë".split(" ");
const LAST = "Ahmed,Andersson,Bauer,Becker,Bianchi,Brown,Carter,Chen,Costa,D'Angelo,de Vries,Dubois,Evans,Fischer,García,Green,Haddad,Hansen,Hughes,Ivanova,Jansen,Johnson,Kaya,Khan,Kim,Kowalski,Kumar,Larsen,Lee,Lopez,Martin,Meyer,Moreau,Müller,Murphy,Nakamura,Nguyen,Novak,O'Brien,Olsen,Patel,Peters,Popov,Quinn,Rahman,Rossi,Santos,Sato,Schmidt,Silva,Singh,Smith,Tanaka,Taylor,Van Dijk,Walker,Wang,Weber,Wilson,Wójcik".split(",");
const STREETS = "Birch,Bridge,Canal,Castle,Cedar,Church,Elm,Field,Forest,Garden,Hill,Lake,Linden,Maple,Market,Meadow,Mill,North,Oak,Orchard,Park,River,School,South,Spring,Station,Willow".split(",");
const STREET_KINDS = ["Street", "Road", "Lane", "Avenue"];
const CITY_STARTS = "Alder,Ash,Brook,Clear,East,Fair,Glen,Green,Harbor,High,Lake,Maple,New,North,Oak,Red,River,Silver,South,Stone,West,White".split(",");
const CITY_ENDS = "bridge,brook,dale,field,ford,haven,mouth,port,ridge,ton,view,wood".split(",");
/**
 * Area codes for numbers from 555-0100 to 555-0199. That block is reserved as "fictitious, non-working numbers":
 * ATIS-0300115 and https://www.nanpa.com/numbering/555-line-numbers, both read on 2026-12-22.
 */
const AREAS = "201 202 203 205 206 207 208 209 210 212 213 214 215 216 217 218 219 303 304 305 307 308 309 312 313 314 315 316 317 318 319 401 402 404 405 406 407 408 409 410 412 413 414 415 417 419".split(" ");
/** Reserved for examples by RFC 2606, so no mail to them reaches a person. */
const DOMAINS = ["example.com", "example.net", "example.org"];
const WORDS = "about after again always around before better between bright careful change clear close corner detail early easy evening every fresh garden gentle green heavy house idea inside large later letter light little long market middle minute morning never often open order outside paper people picture plain quick quiet ready river road second short simple small smooth sometimes steady stone story table their today together toward travel under until usually village warm water weather window winter without wooden yellow young".split(" ");

/* ----------------------------------------------------------------------------------------------- */
/* Checks                                                                                           */
/* ----------------------------------------------------------------------------------------------- */

const day = (text: string | undefined): number => (/^\d{4}-\d{2}-\d{2}$/.test(text ?? "") && new Date(`${text}T00:00:00Z`).toJSON()?.startsWith(text as string) ? Date.parse(`${text}T00:00:00Z`) : NaN);
const amount = (text: string | undefined): number => (/^\s*-?\d+(?:\.\d+)?\s*$/.test(text ?? "") ? Number(text) : NaN);

/** What has to be changed before rows can be made. `column` counts from 0. */
export function columnProblems(columns: readonly DataColumn[]): { column: number; text: string }[] {
  const out: { column: number; text: string }[] = [];
  const seen = new Set<string>();
  columns.forEach((column, i) => {
    const no = (text: string) => out.push({ column: i, text });
    const name = column.name.trim();
    if (!name) no("The column needs a name.");
    else if (seen.has(name.toLowerCase())) no("Another column has this name.");
    seen.add(name.toLowerCase());
    if (column.type === "number") {
      const [from, to] = [amount(column.from ?? "0"), amount(column.to ?? "1000")];
      if (Number.isNaN(from) || Number.isNaN(to)) no("From and To must be numbers, such as 0 or 9.99.");
      else if (from > to) no("From is larger than To.");
      else if (Math.max(Math.abs(from), Math.abs(to)) * 10 ** (column.decimals ?? 0) > Number.MAX_SAFE_INTEGER) no("These numbers are too large for exact values.");
    }
    if (column.type === "date") {
      const [from, to] = [day(column.from ?? DATES.from), day(column.to ?? DATES.to)];
      if (Number.isNaN(from) || Number.isNaN(to)) no("From and To must be dates.");
      else if (from > to) no("From is later than To.");
    }
    if (column.type === "choice" && !column.choices?.some((choice) => choice.trim())) no("The list is empty.");
  });
  return out;
}
/** Columns from a shared link, which anyone may have written: only what this file knows, inside the limits. */
export function safeColumns(value: unknown): DataColumn[] {
  if (!Array.isArray(value)) return [];
  const text = (item: unknown, longest: number) => (typeof item === "string" ? item.slice(0, longest) : undefined);
  const whole = (item: unknown, least: number, most: number) => (typeof item === "number" && Number.isFinite(item) ? Math.min(most, Math.max(least, Math.round(item))) : undefined);
  return value.slice(0, TEST_DATA_LIMITS.columns).flatMap((item: unknown): DataColumn[] => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const known = COLUMN_TYPES.find((type) => type.value === raw.type);
    if (!known) return [];
    const all: DataColumn = {
      name: text(raw.name, TEST_DATA_LIMITS.nameLength) ?? "",
      type: known.value,
      part: known.parts?.find((part) => part.value === raw.part)?.value,
      from: text(raw.from, 30),
      to: text(raw.to, 30),
      decimals: whole(raw.decimals, 0, TEST_DATA_LIMITS.decimals),
      choices: Array.isArray(raw.choices) ? raw.choices.slice(0, TEST_DATA_LIMITS.choices).map((choice) => text(choice, TEST_DATA_LIMITS.choiceLength) ?? "") : undefined,
      words: whole(raw.words, 1, TEST_DATA_LIMITS.words),
      longest: whole(raw.longest, 1, 10_000),
      empty: whole(raw.empty, 0, 100),
    };
    return [Object.fromEntries(Object.entries(all).filter(([, field]) => field !== undefined)) as unknown as DataColumn];
  });
}

/** Fixed days and not "today", so that a link gives the same rows next year. */
export const DATES = { from: "2024-01-01", to: "2026-12-31" } as const;

/* ----------------------------------------------------------------------------------------------- */
/* Rows                                                                                             */
/* ----------------------------------------------------------------------------------------------- */

/** Any text as a number of 32 bits (FNV-1a). */
function hash(text: string): number {
  let out = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) out = Math.imul(out ^ text.charCodeAt(i), 0x01000193);
  return out >>> 0;
}
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f' ]/g, "").replace(/ł/g, "l").toLowerCase();
const cut = (text: string, longest: number | undefined) => (longest && text.length > longest ? text.slice(0, longest).trimEnd() : text);

type Maker = (row: number, person: { first: string; last: string }, random: () => number) => DataValue;

function maker(column: DataColumn): Maker {
  const pick = <T,>(list: readonly T[], random: () => number) => list[Math.floor(random() * list.length)] as T;
  const { part, longest } = column;
  switch (column.type) {
    case "row":
      return (row) => row;
    case "name":
      return (_, { first, last }) => cut(part === "first" ? first : part === "last" ? last : `${first} ${last}`, longest);
    case "email":
      // The row number keeps every address different, as most tables want it.
      return (row, { first, last }, random) => {
        const domain = pick(DOMAINS, random);
        const full = `${plain(first)}.${plain(last)}${row}@${domain}`;
        return longest && full.length > longest ? cut(`u${row}@${domain}`, longest) : full;
      };
    case "phone":
      return (_row, _person, random) => cut(`+1 ${pick(AREAS, random)}-555-01${String(Math.floor(random() * 100)).padStart(2, "0")}`, longest);
    case "address":
      return (_row, _person, random) => {
        const street = `${1 + Math.floor(random() * 250)} ${pick(STREETS, random)} ${pick(STREET_KINDS, random)}`;
        const city = `${pick(CITY_STARTS, random)}${pick(CITY_ENDS, random)}`;
        const code = String(Math.floor(random() * 100_000)).padStart(5, "0");
        return cut(part === "street" ? street : part === "city" ? city : part === "code" ? code : `${street}, ${code} ${city}`, longest);
      };
    case "date": {
      const from = day(column.from ?? DATES.from);
      const days = (day(column.to ?? DATES.to) - from) / 86_400_000 + 1;
      return (_row, _person, random) => {
        const at = new Date(from + Math.floor(random() * days) * 86_400_000 + (part === "time" ? Math.floor(random() * 86_400) * 1000 : 0)).toISOString();
        return part === "time" ? `${at.slice(0, 19)}Z` : at.slice(0, 10);
      };
    }
    case "number": {
      const factor = 10 ** Math.min(TEST_DATA_LIMITS.decimals, Math.max(0, Math.floor(column.decimals ?? 0)));
      const from = Math.ceil(amount(column.from ?? "0") * factor - 1e-6);
      const to = Math.floor(amount(column.to ?? "1000") * factor + 1e-6);
      return (_row, _person, random) => (from + Math.floor(random() * (Math.max(from, to) - from + 1))) / factor;
    }
    case "choice": {
      const choices = (column.choices ?? []).map((choice) => choice.trim()).filter(Boolean);
      return (_row, _person, random) => pick(choices, random);
    }
    case "text": {
      const most = Math.min(TEST_DATA_LIMITS.words, Math.max(1, column.words ?? 12));
      return (_row, _person, random) => {
        const count = Math.ceil(most / 2) + Math.floor(random() * (Math.floor(most / 2) + 1));
        const words: string[] = [];
        for (let i = 0; i < count; i++) words.push(pick(WORDS, random));
        let text = words.join(" ");
        if (longest && text.length > longest) text = text.slice(0, longest + 1).replace(/ [^ ]*$/, "").slice(0, longest);
        return text.charAt(0).toUpperCase() + text.slice(1);
      };
    }
    case "uuid":
      return (_row, _person, random) => uuidV4((length) => Uint8Array.from({ length }, () => Math.floor(random() * 256)));
    case "boolean":
      return (_row, _person, random) => random() < 0.5;
  }
}

/**
 * The rows, one after another. Each column draws from its own source, so a new column at the end changes no other one, and
 * more rows leave the first ones as they are.
 */
export function* testRows(columns: readonly DataColumn[], seed: string, rows: number): Generator<DataValue[]> {
  const people = seededRandom(hash(`${seed}\n`));
  const parts = columns.map((column, i) => ({ make: maker(column), random: seededRandom(hash(`${seed}\n${i}`)), gaps: seededRandom(hash(`${seed}\n${i}\nempty`)), empty: Math.min(100, Math.max(0, column.empty ?? 0)) / 100 }));
  for (let row = 1; row <= rows; row++) {
    const person = { first: FIRST[Math.floor(people() * FIRST.length)] as string, last: LAST[Math.floor(people() * LAST.length)] as string };
    yield parts.map(({ make, random, gaps, empty }) => {
      const value = make(row, person, random);
      return gaps() < empty ? null : value;
    });
  }
}

/* ----------------------------------------------------------------------------------------------- */
/* Files                                                                                            */
/* ----------------------------------------------------------------------------------------------- */

export type SqlDialect = "postgresql" | "mysql" | "sqlite" | "sqlserver";
export const TEST_DATA_DIALECTS: readonly { value: SqlDialect; label: string }[] = [
  { value: "postgresql", label: "PostgreSQL" },
  { value: "mysql", label: "MySQL and MariaDB" },
  { value: "sqlite", label: "SQLite" },
  { value: "sqlserver", label: "SQL Server" },
];
export type TestDataFormat = "json" | "csv" | "sql";
export interface TestDataOptions {
  columns: readonly DataColumn[];
  seed: string;
  rows: number;
  format: TestDataFormat;
  dialect?: SqlDialect;
  /** For SQL. A dot separates a schema from a table. */
  table?: string;
}

/** A name of a table or a column, in the quotes of the dialect. */
export function sqlName(name: string, dialect: SqlDialect): string {
  const clean = name.replaceAll("\0", "");
  if (dialect === "mysql") return `\`${clean.replaceAll("`", "``")}\``;
  if (dialect === "sqlserver") return `[${clean.replaceAll("]", "]]")}]`;
  return `"${clean.replaceAll('"', '""')}"`;
}

/** A value as the dialect writes it. */
export function sqlValue(value: DataValue, dialect: SqlDialect, isTime = false): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return dialect === "sqlite" || dialect === "sqlserver" ? (value ? "1" : "0") : value ? "TRUE" : "FALSE";
  // Without the Z, because a column without a time zone refuses or ignores it.
  let text = (isTime ? value.replace("Z", "").replace("T", dialect === "sqlserver" ? "T" : " ") : value).replaceAll("\0", "").replaceAll("'", "''");
  // MySQL reads a backslash as the start of an escape, unless a server setting turns that off.
  if (dialect === "mysql") text = text.replaceAll("\\", "\\\\");
  return `${dialect === "sqlserver" && /[^\x20-\x7e]/.test(text) ? "N" : ""}'${text}'`;
}

/** SQL Server takes up to 1,000 rows in one INSERT. */
const ROWS_PER_INSERT = 500;
const ROWS_PER_PIECE = 250;

/** The file in pieces of a few hundred rows, so that a page can breathe between them. */
export function* testDataParts({ columns, seed, rows, format, dialect = "postgresql", table = "test_data" }: TestDataOptions): Generator<string> {
  const names = columns.map(({ name }) => name.trim());
  const source = testRows(columns, seed, rows);
  const take = () => {
    const out: DataValue[][] = [];
    while (out.length < ROWS_PER_PIECE) {
      const { value, done } = source.next();
      if (done) break;
      out.push(value);
    }
    return out;
  };
  if (format === "csv") yield* writeCsvParts([names], ",");
  const start = `INSERT INTO ${(table.trim() || "test_data").split(".").map((part) => sqlName(part, dialect)).join(".")} (${names.map((name) => sqlName(name, dialect)).join(", ")}) VALUES\n`;
  const times = columns.map(({ type, part }) => type === "date" && part === "time");
  const keys = names.map((name) => JSON.stringify(name));
  for (let done = 0, list = take(); list.length; list = take()) {
    const last = done + list.length >= rows;
    if (format === "csv") yield [...writeCsvParts(list.map((row) => row.map((value) => (value === null ? "" : String(value)))), ",")].join("");
    else if (format === "json") yield `${done ? "" : "[\n"}${list.map((row) => `  {${row.map((value, i) => `${keys[i]}: ${JSON.stringify(value)}`).join(", ")}}`).join(",\n")}${last ? "\n]\n" : ",\n"}`;
    else yield list.map((row, i) => {
      const at = done + i;
      const ends = at + 1 === rows || (at + 1) % ROWS_PER_INSERT === 0;
      return `${at % ROWS_PER_INSERT === 0 ? start : ""}  (${row.map((value, c) => sqlValue(value, dialect, times[c])).join(", ")})${ends ? ";\n" : ",\n"}`;
    }).join("");
    done += list.length;
  }
}

/* ----------------------------------------------------------------------------------------------- */
/* Guessing columns                                                                                 */
/* ----------------------------------------------------------------------------------------------- */

export type GuessedColumns = { ok: true; columns: DataColumn[]; table: string | null } | { ok: false; error: string };

/** "customerEmail" and "customer_email" become " customer email ". */
const wordsOf = (name: string) => ` ${name.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase()} `;

/** What a name says about a text column. */
function byName(name: string): Pick<DataColumn, "type" | "part" | "words"> | null {
  const words = wordsOf(name);
  const has = (list: string) => new RegExp(` (?:${list}) `).test(words);
  if (has("e ?mail|mail|email address")) return { type: "email" };
  if (has("phone|telephone|tel|mobile|cell|fax|phone number")) return { type: "phone" };
  if (has("uuid|guid")) return { type: "uuid" };
  if (has("first name|firstname|given name|forename")) return { type: "name", part: "first" };
  if (has("last name|lastname|surname|family name")) return { type: "name", part: "last" };
  if (has("zip|zip code|zipcode|postal code|postcode|post code|plz")) return { type: "address", part: "code" };
  if (has("city|town")) return { type: "address", part: "city" };
  if (has("street|address line 1|address1|street address")) return { type: "address", part: "street" };
  if (has("address")) return { type: "address", part: "full" };
  if (/^ (?:(?:full|customer|user|contact|person|display|author|owner|employee) )?name $/.test(words) || has("fullname|full name|customer|author|contact|employee")) return { type: "name", part: "full" };
  if (has("description|notes?|comments?|message|body|content|bio|summary|text")) return { type: "text", words: 16 };
  if (has("title|subject|label|product|item|product name")) return { type: "text", words: 4 };
  return null;
}

const DAY = /^(\d{4}-\d{2}-\d{2})(?:[T ]\d{2}:\d{2}.*)?$/;

function fromValues(name: string, values: readonly unknown[]): DataColumn {
  const filled = values.filter((value) => value !== null && value !== undefined && value !== "");
  const empty = Math.round((1 - filled.length / Math.max(1, values.length)) * 100);
  const base = { name, ...(empty && filled.length ? { empty } : {}) };
  if (filled.length && filled.every((value) => typeof value === "boolean")) return { ...base, type: "boolean" };
  if (filled.length && filled.every((value) => typeof value === "number")) {
    const numbers = filled as number[];
    if (/ id $/.test(wordsOf(name)) && wordsOf(name).trim() === "id" && numbers.every(Number.isInteger)) return { ...base, type: "row" };
    const decimals = Math.min(TEST_DATA_LIMITS.decimals, Math.max(...numbers.map((value) => (/\.(\d+)$/.exec(String(value))?.[1] ?? "").length)));
    const [least, most] = [Math.min(...numbers), Math.max(...numbers)];
    // One value says little about the range.
    const [from, to] = least === most ? [Math.min(0, least), Math.max(10, most * 2)] : [least, most];
    return { ...base, type: "number", from: fixed(from), to: fixed(to), decimals };
  }
  const texts = filled.map((value) => (typeof value === "object" ? JSON.stringify(value) : String(value)));
  if (texts.length && texts.every((text) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text))) return { ...base, type: "uuid" };
  if (texts.length && texts.every((text) => DAY.test(text) && !Number.isNaN(day(text.slice(0, 10))))) {
    const days = texts.map((text) => text.slice(0, 10)).sort();
    const same = days[0] === days[days.length - 1];
    return { ...base, type: "date", part: texts.some((text) => text.length > 10) ? "time" : "date", from: same ? DATES.from : days[0], to: same ? DATES.to : days[days.length - 1] };
  }
  if (texts.length && texts.every((text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))) return { ...base, type: "email" };
  const named = byName(name);
  if (named) return { ...base, ...named };
  // A few short texts that come again and again are a list, such as "open" and "paid".
  const distinct = [...new Set(texts)];
  if (distinct.length >= 2 && distinct.length <= 10 && distinct.length <= texts.length / 2 && distinct.every((text) => text.length <= 40 && !/[\n@]/.test(text))) return { ...base, type: "choice", choices: distinct };
  const longest = Math.max(0, ...texts.map((text) => text.split(/\s+/).length));
  return { ...base, type: "text", words: Math.min(TEST_DATA_LIMITS.words, Math.max(2, longest)) };
}
const fixed = (value: number) => (Math.abs(value) < 1e15 ? value.toFixed(TEST_DATA_LIMITS.decimals).replace(/\.?0+$/, "") : "0");

function fromJson(text: string): GuessedColumns {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "This is not valid JSON." };
  }
  // { "users": [ … ] } is common in answers of an API.
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const lists = Object.values(data).filter((value) => Array.isArray(value) && value.some((item) => item && typeof item === "object" && !Array.isArray(item)));
    if (lists.length === 1) data = lists[0];
  }
  const items = (Array.isArray(data) ? data : [data]).slice(0, 1000).filter((item): item is Record<string, unknown> => !!item && typeof item === "object" && !Array.isArray(item));
  const names = [...new Set(items.flatMap((item) => Object.keys(item)))];
  if (!names.length) return { ok: false, error: "There is no object with named values in this JSON." };
  if (names.length > TEST_DATA_LIMITS.columns) return { ok: false, error: `This has ${names.length} names. Up to ${TEST_DATA_LIMITS.columns} columns are possible.` };
  return { ok: true, table: null, columns: names.map((name) => fromValues(name.slice(0, TEST_DATA_LIMITS.nameLength), items.map((item) => (Object.hasOwn(item, name) ? item[name] : undefined)))) };
}

/** Splits at commas outside brackets and quotes. */
function splitList(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (ch === "'" || ch === '"' || ch === "`") {
      const end = text.indexOf(ch, i + 1);
      i = end < 0 ? text.length : end;
    } else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, text.slice(from)].map((part) => part.trim()).filter(Boolean);
}
const NAME = /(?:"(?:[^"]|"")+"|`(?:[^`]|``)+`|\[(?:[^\]]|\]\])+\]|[\p{L}_][\p{L}\p{N}_$#@]*)/u.source;
const bare = (name: string) => (/^["`[]/.test(name) ? name.slice(1, -1).replace(/""|``|\]\]/g, (pair) => pair[0] as string) : name);

/** Removes comments, and leaves the texts in quotes alone. */
const withoutComments = (sql: string) => sql.replace(/('(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`)|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, (_, quoted?: string) => quoted ?? " ");

function fromSql(text: string): GuessedColumns {
  const sql = withoutComments(text);
  const start = new RegExp(String.raw`\bcreate\s+(?:(?:global|local)\s+)?(?:temp(?:orary)?\s+|unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(${NAME}(?:\s*\.\s*${NAME}){0,2})\s*\(`, "iu").exec(sql);
  if (!start) return { ok: false, error: "There is no CREATE TABLE statement with columns in this text." };
  let depth = 1;
  let end = start.index + start[0].length;
  const from = end;
  for (; end < sql.length && depth > 0; end++) {
    const ch = sql[end] as string;
    if (ch === "'" || ch === '"' || ch === "`") {
      const close = sql.indexOf(ch, end + 1);
      end = close < 0 ? sql.length : close;
    } else if (ch === "(") depth++;
    else if (ch === ")") depth--;
  }
  if (depth > 0) return { ok: false, error: "The closing bracket of the CREATE TABLE statement is missing." };
  const parts = splitList(sql.slice(from, end - 1));
  const keys = new Set(parts.flatMap((part) => (/^(?:constraint\s+\S+\s+)?primary\s+key\b[^(]*\(([^(),]+)\)/i.exec(part)?.[1] ?? "").split(",").map((name) => bare(name.trim()).toLowerCase())).filter(Boolean));
  const columns: DataColumn[] = [];
  for (const part of parts) {
    if (/^(?:constraint|primary\s+key|foreign\s+key|unique\s*(?:key|index|\()|check\s*\(|exclude\s|(?:key|index)\b[^(]*\((?!\s*(?:\d|max))|(?:fulltext|spatial)\s|like\s|period\s+for)/i.test(part)) continue;
    const match = new RegExp(String.raw`^(${NAME})\s*(${NAME})?\s*(?:varying|precision)?\s*(?:\(([^)]*)\))?([\s\S]*)$`, "iu").exec(part);
    if (!match) continue;
    const name = bare(match[1] as string).slice(0, TEST_DATA_LIMITS.nameLength);
    columns.push(fromSqlType(name, bare(match[2] ?? "").toLowerCase(), match[3] ?? "", match[4] ?? "", keys.has(name.toLowerCase())));
  }
  if (!columns.length) return { ok: false, error: "No columns were found in the CREATE TABLE statement." };
  if (columns.length > TEST_DATA_LIMITS.columns) return { ok: false, error: `This table has ${columns.length} columns. Up to ${TEST_DATA_LIMITS.columns} are possible.` };
  return { ok: true, columns, table: (start[1] as string).split(/\s*\.\s*(?=["`[\p{L}_])/u).map(bare).join(".") };
}

function fromSqlType(name: string, type: string, args: string, rest: string, isKey: boolean): DataColumn {
  const words = wordsOf(name);
  const primary = isKey || /\bprimary\s+key\b/i.test(rest);
  const base = { name };
  if (type === "enum" || type === "set") return { ...base, type: "choice", choices: [...args.matchAll(/'((?:[^']|'')*)'/g)].map((found) => (found[1] as string).replaceAll("''", "'")) };
  // CHECK (status IN ('open', 'paid')) names the values as well.
  const allowed = /\bcheck\s*\([^()]*\bin\s*\(((?:\s*'(?:[^']|'')*'\s*,?)+)\)/i.exec(`${args ? `(${args})` : ""}${rest}`);
  if (allowed) return { ...base, type: "choice", choices: [...(allowed[1] as string).matchAll(/'((?:[^']|'')*)'/g)].map((found) => (found[1] as string).replaceAll("''", "'")) };
  if (type === "uuid" || type === "uniqueidentifier") return { ...base, type: "uuid" };
  if (/^(?:bool|boolean|bit)$/.test(type) || (type === "tinyint" && args.trim() === "1")) return { ...base, type: "boolean" };
  if (/serial$/.test(type)) return { ...base, type: "row" };
  if (/^(?:tiny|small|medium|big)?int(?:eger)?\d?$/.test(type)) {
    if (primary || /\b(?:auto_?increment|identity|generated)\b/i.test(rest)) return { ...base, type: "row" };
    const [from, to] = / (?:year) /.test(words) ? ["1990", "2026"] : / age /.test(words) ? ["18", "90"] : type === "tinyint" ? ["0", "100"] : ["1", "1000"];
    return { ...base, type: "number", from, to };
  }
  if (/^(?:decimal|numeric|dec|number|float|real|double|money|smallmoney)\d?$/.test(type)) {
    const [size, scale] = args.split(",").map((part) => Number.parseInt(part, 10));
    const decimals = type === "money" || type === "smallmoney" ? 2 : Math.min(TEST_DATA_LIMITS.decimals, scale || (/^(?:float|real|double)/.test(type) ? 2 : 0));
    // DECIMAL(4,2) ends at 99.99.
    const before = size ? size - (scale || 0) : 3;
    return { ...base, type: "number", from: "0", to: before >= 3 ? "1000" : before <= 0 ? "0" : String(10 ** before - 1), decimals };
  }
  if (/^(?:timestamp|timestamptz|datetime2?|smalldatetime|datetimeoffset)$/.test(type)) return { ...base, type: "date", part: "time", from: DATES.from, to: DATES.to };
  if (type === "date") return / (?:birth|birthday|birthdate|dob|born) /.test(words) ? { ...base, type: "date", part: "date", from: "1950-01-01", to: "2007-12-31" } : { ...base, type: "date", part: "date", from: DATES.from, to: DATES.to };
  const longest = /char/.test(type) && /^\s*\d+\s*(?:char|byte)?\s*$/i.test(args) ? Number.parseInt(args, 10) : undefined;
  const limit = longest ? { longest } : {};
  if (longest === 36 && / (?:id|uuid|guid) /.test(words)) return { ...base, type: "uuid" };
  const named = byName(name);
  if (named) return { ...base, ...named, ...limit };
  return { ...base, type: "text", words: longest && longest < 60 ? 3 : 8, ...limit };
}

/** Guesses the columns from a JSON sample or a CREATE TABLE statement. */
export function guessColumns(text: string): GuessedColumns {
  const input = text.trim();
  if (!input) return { ok: false, error: "There is nothing to read." };
  return /^[[{]/.test(input) ? fromJson(input) : fromSql(input);
}
