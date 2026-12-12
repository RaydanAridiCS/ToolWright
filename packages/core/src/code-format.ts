/**
 * Shared types, limits, byte-size reporting, syntax-error formatting and HTML minifier
 * for the HTML, CSS and JavaScript formatters/minifiers.
 * Keep this file lightweight and free of React, the DOM, the network and heavy parser bundles.
 */

export type CodeLanguage = "html" | "css" | "javascript";
export type CodeAction = "format" | "minify";
export type CodeIndent = "2" | "4" | "tab";

export interface CodeFormatOptions {
  action: CodeAction;
  indent?: CodeIndent;
  printWidth?: number;
  singleQuote?: boolean;
  /** JavaScript minify only: rename local variables. Off by default. */
  mangle?: boolean;
}

export const CODE_FORMAT_LIMITS = {
  maxChars: 1_000_000,
  minPrintWidth: 40,
  maxPrintWidth: 200,
} as const;

export const PRINT_WIDTH_OPTIONS = [
  { value: "80", label: "80 characters" },
  { value: "100", label: "100 characters" },
  { value: "120", label: "120 characters" },
] as const;

export const INDENT_OPTIONS = [
  { value: "2", label: "2 spaces" },
  { value: "4", label: "4 spaces" },
  { value: "tab", label: "Tab" },
] as const;

const utf8 = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return utf8.encode(text).length;
}

export interface ByteDeltaSummary {
  inputBytes: number;
  outputBytes: number;
  savedBytes: number;
  savedPercent: number;
}

export function computeByteDelta(input: string, output: string): ByteDeltaSummary {
  const inputBytes = utf8ByteLength(input);
  const outputBytes = utf8ByteLength(output);
  const savedBytes = inputBytes - outputBytes;
  const savedPercent = inputBytes > 0 ? Math.round((savedBytes / inputBytes) * 100) : 0;
  return { inputBytes, outputBytes, savedBytes, savedPercent };
}

export function validateCodeInput(input: string, languageLabel: string): string {
  if (!input.trim()) {
    throw new Error(`Paste some ${languageLabel} to format or minify.`);
  }
  if (input.length > CODE_FORMAT_LIMITS.maxChars) {
    throw new Error(
      `This ${languageLabel} input is ${input.length.toLocaleString("en-US")} characters, which exceeds the ${CODE_FORMAT_LIMITS.maxChars.toLocaleString("en-US")}-character browser limit.`,
    );
  }
  return input;
}

export function normalizePrintWidth(raw?: number): number {
  if (raw === undefined || !Number.isFinite(raw)) return 80;
  return Math.min(CODE_FORMAT_LIMITS.maxPrintWidth, Math.max(CODE_FORMAT_LIMITS.minPrintWidth, Math.round(raw)));
}

/**
 * Formats syntax errors from Prettier, CSSO/css-tree and Terser into a consistent,
 * user-readable message that includes line and column numbers when present.
 */
export function formatSyntaxError(err: unknown, languageLabel: string): Error {
  if (!(err instanceof Error)) {
    return new Error(`${languageLabel} syntax error: ${String(err)}`);
  }
  const anyErr = err as Error & {
    loc?: { start?: { line?: number; column?: number } };
    line?: number;
    col?: number;
    column?: number;
  };
  const line = anyErr.loc?.start?.line ?? anyErr.line;
  const col =
    anyErr.loc?.start?.column ??
    (typeof anyErr.column === "number" ? anyErr.column : typeof anyErr.col === "number" ? anyErr.col + 1 : undefined);

  const firstLine = err.message
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0) ?? "Unexpected syntax.";
  // Remove redundant "(line:col)" suffix if Prettier already appended it
  const clean = firstLine.replace(/\s*\(\d+:\d+\)\s*$/, "").trim();

  if (typeof line === "number" && line > 0) {
    const pos = typeof col === "number" && col > 0 ? `Line ${line}, column ${col}` : `Line ${line}`;
    return new Error(`${languageLabel} syntax error (${pos}): ${clean}`);
  }
  return new Error(`${languageLabel} syntax error: ${clean}`);
}

const RAW_PRESERVE_TAGS = new Set(["pre", "code", "textarea", "script", "style"]);

function compactTagWhitespace(tag: string): string {
  // Collapse whitespace outside single- or double-quoted attribute values inside a single HTML tag.
  let out = "";
  let quote: '"' | "'" | null = null;
  let pendingSpace = false;
  for (let i = 0; i < tag.length; i++) {
    const ch = tag[i]!;
    if (quote) {
      out += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (pendingSpace) {
        out += " ";
        pendingSpace = false;
      }
      quote = ch;
      out += ch;
      continue;
    }
    if (/\s/.test(ch)) {
      pendingSpace = out.length > 0 && !out.endsWith("<") && !out.endsWith("=");
      continue;
    }
    if (ch === "=" || ch === ">") {
      pendingSpace = false;
      out += ch;
      continue;
    }
    if (ch === "/" && tag[i + 1] === ">") {
      pendingSpace = false;
      out += "/>";
      i++;
      continue;
    }
    if (pendingSpace) {
      out += " ";
      pendingSpace = false;
    }
    out += ch;
  }
  return out;
}

/**
 * Pure TypeScript HTML minifier: removes standard HTML comments, collapses whitespace in
 * normal text and tags, and preserves `<pre>`, `<code>`, `<textarea>`, `<script>` and `<style>` verbatim.
 * Never returns output larger than the input.
 */
export function minifyHtmlCore(input: string): string {
  const n = input.length;
  let i = 0;
  let out = "";
  const preserveStack: string[] = [];

  while (i < n) {
    // HTML comment
    if (input.startsWith("<!--", i)) {
      const end = input.indexOf("-->", i + 4);
      if (end < 0) {
        out += input.slice(i);
        break;
      }
      const comment = input.slice(i, end + 3);
      // Keep conditional comments or preserve verbatim inside raw blocks
      if (preserveStack.length > 0 || comment.startsWith("<!--[if")) {
        out += comment;
      }
      i = end + 3;
      continue;
    }

    // Tag
    if (input[i] === "<") {
      let j = i + 1;
      let quote: '"' | "'" | null = null;
      while (j < n) {
        const ch = input[j]!;
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === ">") {
          j++;
          break;
        }
        j++;
      }
      const rawTag = input.slice(i, j);
      const match = /^<\s*(\/)?\s*([a-zA-Z][a-zA-Z0-9:-]*)/.exec(rawTag);
      if (match) {
        const isClosing = Boolean(match[1]);
        const tagName = match[2]!.toLowerCase();
        const isSelfClosing = rawTag.endsWith("/>");
        if (isClosing) {
          if (preserveStack.length > 0 && preserveStack[preserveStack.length - 1] === tagName) {
            preserveStack.pop();
          }
          out += `</${match[2]!}>`;
        } else {
          out += preserveStack.length > 0 ? rawTag : compactTagWhitespace(rawTag);
          if (!isSelfClosing && RAW_PRESERVE_TAGS.has(tagName)) {
            preserveStack.push(tagName);
          }
        }
      } else {
        out += rawTag;
      }
      i = j;
      continue;
    }

    // Text node until next "<"
    const nextLt = input.indexOf("<", i);
    const end = nextLt < 0 ? n : nextLt;
    const text = input.slice(i, end);
    if (preserveStack.length > 0) {
      out += text;
    } else if (/^\s+$/.test(text)) {
      // Inter-tag whitespace: drop newlines/indent between block tags, keep single space only between inline text/tags if needed
      if (text.includes("\n") || text.includes("\r")) {
        // Pure indentation between lines -> drop
      } else if (out.length > 0 && end < n) {
        out += " ";
      }
    } else {
      out += text.replace(/\s+/g, " ");
    }
    i = end;
  }

  const trimmed = out.trim();
  return trimmed.length <= input.length ? trimmed : input;
}
