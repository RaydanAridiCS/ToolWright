/** Logic for the TOML Validator & Converter tool. Keep this file free of React, the DOM and the network. */

import { parse, TomlError } from "smol-toml";

export interface TomlValidationError {
  message: string;
  line?: number;
  column?: number;
}

export interface TomlValidationResult {
  valid: boolean;
  value?: unknown;
  error?: TomlValidationError;
}

export interface TomlToJsonOptions {
  /** Spaces per level, or "tab". Default 2. */
  indent?: number | "tab";
}

/**
 * Parse and validate a TOML document.
 * Returns the parsed value on success, or a readable error with line and column when possible.
 */
export function validateToml(input: string): TomlValidationResult {
  const trimmed = input.trim();
  if (trimmed === "") {
    return { valid: false, error: { message: "TOML cannot be empty. Paste a document to validate it." } };
  }

  try {
    const value = parse(input, { integersAsBigInt: "asNeeded" });
    return { valid: true, value };
  } catch (error) {
    return { valid: false, error: parseTomlError(error) };
  }
}

/**
 * Convert a TOML document to formatted JSON.
 * Throws a readable `Error` if the TOML is invalid.
 */
export function tomlToJson(input: string, options: TomlToJsonOptions = {}): string {
  const result = validateToml(input);
  if (!result.valid) {
    const e = result.error!;
    const location = e.line ? `Line ${e.line}${e.column ? `, column ${e.column}` : ""}: ` : "";
    throw new Error(`${location}${e.message}`);
  }

  const unit = options.indent === "tab" ? "\t" : " ".repeat(options.indent ?? 2);
  return JSON.stringify(result.value, replacer, unit) + "\n";
}

/** JSON replacer that keeps Date and BigInt values readable. */
function replacer(_key: string, value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  return value;
}

function parseTomlError(error: unknown): TomlValidationError {
  if (error instanceof TomlError) {
    const firstLine = error.message.split("\n", 1)[0] ?? error.message;
    const clean = firstLine.replace(/^Invalid TOML document:\s*/i, "").trim();
    return {
      message: clean || firstLine,
      line: error.line,
      column: error.column,
    };
  }

  if (!(error instanceof Error)) {
    return { message: String(error) };
  }

  const message = error.message;
  const match = /line\s+(\d+)(?:\s*,\s*column\s+(\d+))?/i.exec(message);
  if (match) {
    const line = Number(match[1]);
    const column = match[2] ? Number(match[2]) : undefined;
    const clean = message.replace(/^(?:Error:\s*)?line\s+\d+(?:\s*,\s*column\s+\d+)?[:\s]*/i, "").trim();
    return { message: clean || message, line, column };
  }

  return { message };
}

/* ----------------------------------------------------------------------------------------------- */
/* JSON to TOML serialization                                                                       */
/* ----------------------------------------------------------------------------------------------- */

const BARE_KEY = /^[A-Za-z0-9_-]+$/;
const MAX_TOML_DEPTH = 64;
const MAX_JSON_TO_TOML_CHARS = 1_000_000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function escapeBasicString(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    const code = value.charCodeAt(i);
    if (ch === "\\") out += "\\\\";
    else if (ch === '"') out += '\\"';
    else if (ch === "\b") out += "\\b";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\f") out += "\\f";
    else if (ch === "\r") out += "\\r";
    else if (code < 0x20 || code === 0x7f) out += `\\u${code.toString(16).padStart(4, "0")}`;
    else out += ch;
  }
  return out;
}

function formatTomlString(value: string, inline: boolean): string {
  // Use multi-line basic strings for strings containing newlines outside inline contexts.
  if (!inline && value.includes("\n") && !value.includes("\r")) {
    let escaped = "";
    for (let i = 0; i < value.length; i++) {
      const ch = value[i]!;
      const code = value.charCodeAt(i);
      if (ch === "\\") escaped += "\\\\";
      else if (ch === "\n" || ch === "\t") escaped += ch;
      else if (ch === "\b") escaped += "\\b";
      else if (ch === "\f") escaped += "\\f";
      else if (code < 0x20 || code === 0x7f) escaped += `\\u${code.toString(16).padStart(4, "0")}`;
      else escaped += ch;
    }
    // Escape any run of 3+ quotes or trailing quotes before the closing """.
    escaped = escaped.replace(/"{3,}/g, (run) => run.replaceAll('"', '\\"'));
    if (escaped.endsWith('"')) escaped = `${escaped.slice(0, -1)}\\"`;
    return `"""\n${escaped}"""`;
  }
  return `"${escapeBasicString(value)}"`;
}

function formatKey(key: string): string {
  return BARE_KEY.test(key) ? key : `"${escapeBasicString(key)}"`;
}

function formatPath(segments: readonly string[]): string {
  return segments.map(formatKey).join(".");
}

function isArrayOfTables(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => isPlainObject(item));
}

function formatInlineValue(value: unknown, path: string, depth: number, allowMultiline: boolean): string {
  if (depth > MAX_TOML_DEPTH) {
    throw new Error(`Input is nested too deeply (over ${MAX_TOML_DEPTH} levels) at "${path}".`);
  }
  if (value === null) {
    throw new Error(`TOML cannot represent null (found at "${path}"). Remove null fields or replace them with a value.`);
  }
  if (value === undefined) {
    throw new Error(`TOML cannot represent undefined (found at "${path}").`);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`TOML serializer does not accept non-finite number ${String(value)} at "${path}".`);
    }
    return Object.is(value, -0) ? "0" : String(value);
  }
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error(`Invalid Date value at "${path}".`);
    }
    return value.toISOString();
  }
  if (typeof value === "string") return formatTomlString(value, !allowMultiline);
  if (Array.isArray(value)) {
    const items = value.map((item, idx) => formatInlineValue(item, `${path}[${idx}]`, depth + 1, false));
    return `[${items.join(", ")}]`;
  }
  if (isPlainObject(value)) {
    const pairs = Object.entries(value).map(([k, v]) => `${formatKey(k)} = ${formatInlineValue(v, `${path}.${k}`, depth + 1, false)}`);
    return `{ ${pairs.join(", ")} }`;
  }
  throw new Error(`Unsupported value type "${typeof value}" at "${path}".`);
}

function serializeTable(
  obj: Record<string, unknown>,
  path: readonly string[],
  blocks: string[],
  depth: number,
  emitHeader: boolean,
): void {
  if (depth > MAX_TOML_DEPTH) {
    throw new Error(`Input is nested too deeply (over ${MAX_TOML_DEPTH} levels) at "${formatPath(path) || "root"}".`);
  }
  const entries = Object.entries(obj);
  const scalars: [string, unknown][] = [];
  const subtables: [string, Record<string, unknown>][] = [];
  const tableArrays: [string, Record<string, unknown>[]][] = [];

  for (const [k, v] of entries) {
    if (v === null) {
      const fullPath = [...path, k].join(".");
      throw new Error(`TOML cannot represent null (found at "${fullPath}"). Remove null fields or replace them with a value.`);
    }
    if (isPlainObject(v)) subtables.push([k, v]);
    else if (isArrayOfTables(v)) tableArrays.push([k, v]);
    else scalars.push([k, v]);
  }

  const lines: string[] = [];
  const hasOwnLines = scalars.length > 0 || (subtables.length === 0 && tableArrays.length === 0);
  if (emitHeader && path.length > 0 && hasOwnLines) {
    lines.push(`[${formatPath(path)}]`);
  }
  for (const [k, v] of scalars) {
    const fullPath = [...path, k].join(".");
    lines.push(`${formatKey(k)} = ${formatInlineValue(v, fullPath, depth + 1, true)}`);
  }
  if (lines.length > 0) blocks.push(lines.join("\n"));

  for (const [k, sub] of subtables) {
    serializeTable(sub, [...path, k], blocks, depth + 1, true);
  }
  for (const [k, list] of tableArrays) {
    const arrPath = [...path, k];
    const header = `[[${formatPath(arrPath)}]]`;
    for (const item of list) {
      const itemEntries = Object.entries(item);
      const itemScalars: [string, unknown][] = [];
      const itemSubtables: [string, Record<string, unknown>][] = [];
      const itemTableArrays: [string, Record<string, unknown>[]][] = [];

      for (const [ik, iv] of itemEntries) {
        if (iv === null) {
          throw new Error(`TOML cannot represent null (found at "${[...arrPath, ik].join(".")}"). Remove null fields or replace them with a value.`);
        }
        if (isPlainObject(iv)) itemSubtables.push([ik, iv]);
        else if (isArrayOfTables(iv)) itemTableArrays.push([ik, iv]);
        else itemScalars.push([ik, iv]);
      }

      const itemLines = [header];
      for (const [ik, iv] of itemScalars) {
        itemLines.push(`${formatKey(ik)} = ${formatInlineValue(iv, [...arrPath, ik].join("."), depth + 2, true)}`);
      }
      blocks.push(itemLines.join("\n"));

      for (const [ik, sub] of itemSubtables) {
        serializeTable(sub, [...arrPath, ik], blocks, depth + 2, true);
      }
      for (const [ik, nestedList] of itemTableArrays) {
        for (const nestedItem of nestedList) {
          const nestedPath = [...arrPath, ik];
          const nestedLines = [`[[${formatPath(nestedPath)}]]`];
          for (const [nk, nv] of Object.entries(nestedItem)) {
            nestedLines.push(`${formatKey(nk)} = ${formatInlineValue(nv, [...nestedPath, nk].join("."), depth + 3, true)}`);
          }
          blocks.push(nestedLines.join("\n"));
        }
      }
    }
  }
}

/**
 * Serializes a plain JavaScript object (including Date values, tables, arrays of tables
 * and multi-line strings) into valid TOML 1.0 text.
 */
export function serializeToml(value: unknown): string {
  if (!isPlainObject(value)) {
    throw new Error("TOML requires a top-level object (table), not an array, null or primitive.");
  }
  const blocks: string[] = [];
  serializeTable(value, [], blocks, 0, false);
  return blocks.length > 0 ? `${blocks.join("\n\n")}\n` : "";
}

/**
 * Parses a JSON document and converts it to TOML 1.0.
 * Throws a readable error for invalid JSON, non-object roots, or values TOML cannot represent (such as null).
 */
export function jsonToToml(input: string): string {
  const trimmed = input.trim();
  if (trimmed === "") {
    throw new Error("JSON cannot be empty. Paste a JSON object to convert it to TOML.");
  }
  if (trimmed.length > MAX_JSON_TO_TOML_CHARS) {
    throw new Error(`Input exceeds the ${MAX_JSON_TO_TOML_CHARS.toLocaleString("en-US")}-character limit.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON: ${msg}`);
  }
  return serializeToml(parsed);
}
