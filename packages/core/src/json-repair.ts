/**
 * Repairs the broken JSON that people copy out of code and AI chats. It only takes a repair that has one reading:
 * where the text could mean two things it stops with a message, and it never makes up a value.
 */
import { JsonSyntaxError, parseJson, positionToLineColumn } from "./json";

export interface JsonChange {
  /** 1-based line in the text that was given. */
  line: number;
  /** What was done, the same words for the same kind of change. */
  message: string;
}

export interface JsonRepair {
  json: string;
  changes: JsonChange[];
  /** The text stops in the middle. What came after is missing and is not recovered. */
  cutOff: boolean;
}

const MAX_DEPTH = 500;
const SPACE = /\s|\uFEFF/;
/** What closes a string that starts with the key. */
const CLOSING: Record<string, string> = { '"': '"', "'": "'", "\u201C": "\u201D\u201C", "\u201D": "\u201D", "\u201E": "\u201C\u201D", "\u2018": "\u2019\u2018", "\u2019": "\u2019" };
/** Words of Python and JavaScript, and what JSON has for them. */
const WORDS: Record<string, string> = { True: "true", False: "false", None: "null", undefined: "null", NaN: "null", Infinity: "null" };
const LITERALS = new Set(["true", "false", "null"]);
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
/** A place where an object or a list with something in it starts, and not a bracket in a sentence. */
const VALUE_START = /\{\s*(?:["'\u201C\u201E\u2018]|[A-Za-z_$][\w$]*\s*:)|\[\s*(?:[[{"'\u201C\u201E\u2018]|-?\d[\d.eE+-]*\s*,)/g;

/** Thrown at the end of the text while something is still open. */
class CutOff extends Error {}

class Repairer {
  readonly changes: JsonChange[] = [];
  readonly closed = { string: 0, list: 0, object: 0 };
  private i: number;
  private lineAt = 0;
  private line = 1;

  constructor(
    private readonly text: string,
    start: number,
    private readonly end: number,
  ) {
    this.i = start;
  }

  get position(): number {
    return this.i;
  }

  private note(message: string, at = this.i): void {
    this.changes.push({ line: this.lineOf(at), message });
  }

  /** Changes are found from top to bottom, so the lines are counted once. */
  private lineOf(at: number): number {
    if (at < this.lineAt) return positionToLineColumn(this.text, at).line;
    for (let k = this.text.indexOf("\n", this.lineAt); k !== -1 && k < at; k = this.text.indexOf("\n", k + 1)) {
      this.line++;
      this.lineAt = k + 1;
    }
    return this.line;
  }

  private refuse(message: string, at = this.i): never {
    throw new JsonSyntaxError({ message, position: at, ...positionToLineColumn(this.text, at) });
  }

  private at(offset = 0): string {
    return this.i + offset < this.end ? (this.text[this.i + offset] as string) : "";
  }

  /** Skips spaces and comments. Says whether there was anything to skip. */
  private skip(): boolean {
    const from = this.i;
    for (;;) {
      while (this.i < this.end && SPACE.test(this.text[this.i] as string)) this.i++;
      const two = this.at() + this.at(1);
      if (two !== "//" && two !== "/*") return this.i > from;
      this.note("Removed a comment");
      const stop = two === "//" ? this.text.indexOf("\n", this.i) : this.text.indexOf("*/", this.i + 2);
      this.i = stop === -1 || stop >= this.end ? this.end : stop + (two === "//" ? 0 : 2);
    }
  }

  value(depth: number): string {
    this.skip();
    const ch = this.at();
    if (ch === "") throw new CutOff();
    if (depth > MAX_DEPTH) this.refuse(`This is nested more than ${MAX_DEPTH} levels deep, which is more than the repair can follow`);
    if (ch === "{") return this.object(depth);
    if (ch === "[") return this.list(depth);
    if (ch in CLOSING) return this.string();
    if (ch === "-" || (ch >= "0" && ch <= "9")) return this.number();
    if (/[A-Za-z_$]/.test(ch)) return this.word();
    if (ch === "," || ch === "]" || ch === "}") this.refuse(`A value is missing before '${ch}'`);
    if (this.text.startsWith("...", this.i) || ch === "\u2026") this.refuse("Something was left out here, and there is no way to know what");
    return this.refuse(`'${ch}' does not start a value`);
  }

  private list(depth: number): string {
    this.i++;
    const items: string[] = [];
    try {
      this.items("]", items, () => this.value(depth + 1));
    } catch (err) {
      if (!(err instanceof CutOff)) throw err;
      this.closed.list++;
      throw new Partial(`[${items.concat(partialOf(err)).join(",")}]`);
    }
    return `[${items.join(",")}]`;
  }

  private object(depth: number): string {
    this.i++;
    const fields: string[] = [];
    let key = "";
    try {
      this.items("}", fields, () => {
        key = "";
        const start = this.i;
        const name = this.key();
        this.skip();
        if (this.at() === "") {
          this.note(`Dropped the name ${name}, because the text stops before its value`, start);
          throw new CutOff();
        }
        if (this.at() !== ":") this.refuse(`Expected ':' after the name ${name}`);
        this.i++;
        key = name;
        this.skip();
        if (this.at() === "") {
          this.note(`Dropped the name ${name}, because the text stops before its value`, start);
          throw new CutOff();
        }
        return `${name}:${this.value(depth + 1)}`;
      });
    } catch (err) {
      if (!(err instanceof CutOff)) throw err;
      this.closed.object++;
      throw new Partial(`{${fields.concat(partialOf(err).map((part) => `${key}:${part}`)).join(",")}}`);
    }
    return `{${fields.join(",")}}`;
  }

  /** The inside of a list or an object: items, commas, and the bracket at the end. */
  private items(close: string, into: string[], read: () => string): void {
    const other = close === "]" ? "}" : "]";
    let comma = -1;
    for (;;) {
      const spaced = this.skip();
      const ch = this.at();
      if (ch === "") {
        if (comma >= 0) this.note("Removed a comma at the end", comma);
        throw new CutOff();
      }
      if (ch === close) {
        if (comma >= 0) this.note("Removed a comma at the end", comma);
        this.i++;
        return;
      }
      if (ch === other) this.refuse(`Found '${other}' where '${close}' was expected`);
      if (into.length > 0 && comma < 0) {
        if (ch === ",") {
          comma = this.i++;
          continue;
        }
        // Without a space between them, a quote inside a string is just as likely as a missing comma.
        if (!spaced) this.refuse(`Expected ',' or '${close}' but found '${ch}'. If a quote is part of the text before it, put a \\ in front of that quote`);
        if (!this.startsItem(close)) this.refuse(`Expected ',' or '${close}' but found '${ch}'`);
        this.note("Added a missing comma");
      }
      if (ch === ",") this.refuse("A value is missing before ','");
      into.push(read());
      comma = -1;
    }
  }

  /** After a missing comma the next thing has to be an item without doubt: a name with a colon, or a value. */
  private startsItem(close: string): boolean {
    const rest = this.text.slice(this.i, Math.min(this.end, this.i + 2000));
    if (close === "}") return /^(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|[\u201C\u201E][^\u201C\u201D\n]*[\u201C\u201D]|[A-Za-z_$][\w$]*)\s*:/.test(rest);
    return /^(?:["'\u201C\u201E\u2018[{\d-]|(?:true|false|null|True|False|None|undefined|NaN)\b)/.test(rest);
  }

  private key(): string {
    const ch = this.at();
    if (ch in CLOSING) {
      const start = this.i;
      try {
        return this.string();
      } catch (err) {
        if (!(err instanceof CutOff)) throw err;
        this.closed.string--;
        this.note("Dropped a name that the text stops in", start);
        throw new CutOff();
      }
    }
    if (!/[A-Za-z_$]/.test(ch)) this.refuse(`Expected a name in quotes but found '${ch}'`);
    const start = this.i;
    while (/[\w$]/.test(this.at())) this.i++;
    const name = JSON.stringify(this.text.slice(start, this.i));
    if (this.i < this.end) this.note("Put quotes around a name", start);
    return name;
  }

  private string(): string {
    const start = this.i;
    const open = this.at();
    const closing = CLOSING[open] as string;
    let out = "";
    this.i++;
    for (;;) {
      const ch = this.at();
      if (ch === "") {
        this.closed.string++;
        if (open !== '"') this.note(quoteNote(open), start);
        throw new Partial(`"${out}"`);
      }
      if (closing.includes(ch)) break;
      if (ch === "\\") {
        const next = this.at(1);
        const unicode = next === "u" ? this.text.slice(this.i + 2, Math.min(this.end, this.i + 6)) : "";
        if (next === "" || (next === "u" && unicode.length < 4 && this.i + 2 + unicode.length >= this.end && /^[\da-f]*$/i.test(unicode))) {
          this.i = this.end; // half of an escape, at the point where the text stops
          continue;
        }
        if (next === "'") out += "'";
        else if (next === "u" ? /^[\da-f]{4}$/i.test(unicode) : '"\\/bfnrt'.includes(next)) out += next === "u" ? `\\u${unicode}` : `\\${next}`;
        else this.refuse(`'\\${next}' has no meaning in JSON. Write '\\\\${next}' for a backslash, or take the backslash away`);
        this.i += next === "u" ? 6 : 2;
        continue;
      }
      if (ch < " ") this.note(ch === "\n" || ch === "\r" ? "Wrote a line break inside a text as \\n" : "Escaped a control character inside a text");
      if (ch === "\r" && this.at(1) === "\n") this.i++;
      out += ch === "\r" ? "\\n" : ch < " " || ch === '"' ? JSON.stringify(ch).slice(1, -1) : ch;
      this.i++;
    }
    this.i++;
    if (open !== '"') this.note(quoteNote(open), start);
    if (/[\p{L}\p{N}_"'\u201C\u201D\u2018\u2019]/u.test(this.at())) this.refuse(`A quote ends the text here, but '${this.at()}' follows. Put a \\ in front of the quote if it is part of the text, or a comma after it if it is not`, this.i - 1);
    return `"${out}"`;
  }

  private number(): string {
    const start = this.i;
    if (this.text.startsWith("-Infinity", start)) {
      this.i++;
      return this.word();
    }
    NUMBER.lastIndex = start;
    const found = NUMBER.exec(this.text)?.[0] ?? "";
    this.i = Math.min(this.end, start + found.length);
    if (/^[-+.\deE]*$/.test(this.text.slice(this.i, this.end)) && this.text.slice(this.i, this.end).length < 8) {
      // More digits may have followed, so the number on the page can be the wrong one.
      this.note("Dropped a number that the text stops in, because digits may be missing", start);
      this.i = this.end;
      throw new CutOff();
    }
    if (found === "" || /[\w.+$-]/.test(this.at())) this.refuse("This is not a number that JSON can hold", start);
    return found;
  }

  private word(): string {
    const start = this.i;
    while (/[\w$]/.test(this.at())) this.i++;
    const word = this.text.slice(start, this.i);
    if (LITERALS.has(word)) return word;
    if (this.i >= this.end && [...LITERALS, ...Object.keys(WORDS)].some((full) => full !== word && full.startsWith(word))) {
      this.note(`Dropped ${word}, because the text stops in that word`, start);
      throw new CutOff();
    }
    if (Object.hasOwn(WORDS, word)) {
      this.note(word === "True" || word === "False" || word === "None" ? `Changed ${word} to ${WORDS[word]}` : `Changed ${word} to null, because JSON has no word for it`, start);
      return WORDS[word] as string;
    }
    if (/[(.]/.test(this.at())) this.refuse(`${word} is code and not a value`, start);
    this.note(`Put quotes around the word ${word}`, start);
    return JSON.stringify(word);
  }
}

/** What there is of a value when the text stops inside it. */
class Partial extends CutOff {
  constructor(readonly json: string) {
    super();
  }
}
const partialOf = (err: CutOff): string[] => (err instanceof Partial ? [err.json] : []);
const quoteNote = (open: string) => (open === "'" ? "Changed single quotes to double quotes" : "Changed curly quotes to straight quotes");
const lineAt = (text: string, at: number) => positionToLineColumn(text, at).line;

/** Reads one value from `start`. The result tells where it ended. */
function readValue(text: string, start: number, end: number): JsonRepair & { stop: number } {
  const repairer = new Repairer(text, start, end);
  try {
    const json = repairer.value(0);
    return { json, changes: repairer.changes, cutOff: false, stop: repairer.position };
  } catch (err) {
    if (!(err instanceof Partial)) {
      if (err instanceof CutOff) throw new JsonSyntaxError({ message: "The text stops before there is a value", position: end, ...positionToLineColumn(text, end) });
      throw err;
    }
    const { string, list, object } = repairer.closed;
    const parts = [[string, "text", "texts"], [list, "list", "lists"], [object, "object", "objects"]].filter(([n]) => n !== 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
    const last = text.slice(0, end).trimEnd().length;
    return { json: err.json, changes: [...repairer.changes, { line: lineAt(text, last), message: `Closed what was still open at the end: ${parts.join(", ")}` }], cutOff: true, stop: end };
  }
}

/** The first bracket that is opened and not closed again, or -1. */
function firstOpen(text: string): number {
  const open: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{" || text[i] === "[") open.push(i);
    else if (text[i] === "}" || text[i] === "]") open.pop();
  }
  return open[0] ?? -1;
}

/**
 * Finds the one JSON value in the text and repairs it. Text around it and a Markdown code fence are left out.
 * Throws a JsonSyntaxError when there is no value, more than one, or a place with two possible readings.
 */
export function repairJsonText(text: string): JsonRepair {
  if (parseJson(text).ok) return { json: text, changes: [], cutOff: false };

  const first = text.search(/[^\s\uFEFF]/);
  const fail = (message: string, at: number): never => {
    throw new JsonSyntaxError({ message, position: at, ...positionToLineColumn(text, at) });
  };
  if (first === -1) fail("There is nothing here", 0);

  VALUE_START.lastIndex = 0;
  let start = "{[".includes(text[first] as string) ? first : (VALUE_START.exec(text)?.index ?? text.search(/[{[]/));
  // A value on its own, such as True or 'text'.
  const alone = start === -1;
  if (alone) {
    if (!/^\s*(?:["'\u201C\u201E\u2018-]|\d|(?:true|false|null|True|False|None|undefined|NaN|Infinity)\b)/.test(text.slice(first, first + 40))) fail("No JSON was found in this text", first);
    start = first;
  } else {
    // A bracket that is still open before this place holds it, so the value starts there. Nothing around it may get lost.
    const outer = firstOpen(text.slice(first, start));
    if (outer !== -1) start = first + outer;
  }

  const before = text.slice(first, start);
  if (/["'\u201D\u2019]\s*:\s*$/.test(before)) fail("This is a part of an object without its { and }. Put them around the whole text", first);
  const fence = /(?:^|\n)[ \t]*(?:`{3,}|~{3,})[^\n`]*\n\s*$/.test(text.slice(0, start));
  // The value in a fence can end without its last brackets. What follows the closing fence is then not a part of it.
  const close = fence ? /\n[ \t]*(?:`{3,}|~{3,})[ \t]*(?:\r?\n|$)/.exec(text.slice(start)) : null;
  const inFence = close ? start + close.index : text.length;
  let read: ReturnType<typeof readValue> | null = null;
  try {
    read = readValue(text, start, text.length);
  } catch (err) {
    if (!close) throw err;
  }
  if (!read || (read.cutOff && close)) read = readValue(text, start, inFence);

  const after = text.slice(read.stop);
  VALUE_START.lastIndex = 0;
  const second = VALUE_START.exec(after);
  if (/^\s*,\s*(?:["'\u201C\u201E\u2018-]|\d)/.test(after)) fail("More follows after this comma. Put { } or [ ] around the whole text if it belongs together", read.stop + after.indexOf(","));
  if (second) fail("There is more than one JSON value here. Paste them one at a time", read.stop + second.index);

  const changes = [...read.changes];
  const isFence = (part: string) => /^\s*(?:`{3,}|~{3,})[^\n`]*\s*$/.test(part);
  if (before.trim()) changes.unshift({ line: lineAt(text, first), message: isFence(before) ? "Removed a code fence" : fence ? "Removed the text and the code fence before the JSON" : "Removed the text before the JSON" });
  if (after.trim()) {
    const at = read.stop + after.search(/\S/);
    const rest = after.replace(/^\s*(?:`{3,}|~{3,})/, "");
    changes.push({ line: lineAt(text, at), message: rest === after ? "Removed the text after the JSON" : rest.trim() ? "Removed the code fence and the text after the JSON" : "Removed a code fence" });
  }

  const checked = parseJson(read.json);
  if (!checked.ok) fail(checked.error.message, start);
  return { json: read.json, changes, cutOff: read.cutOff };
}
