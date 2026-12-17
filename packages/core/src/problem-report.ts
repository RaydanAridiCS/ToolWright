/**
 * The text of a problem report, and the links that open it in the visitor's own mail app or GitHub account.
 *
 * A report holds only what the visitor can see in it. The page address is cut before "?" and "#", because tools keep
 * the visitor's input there, and nothing is read from the tool itself. An error message can contain a file name, so it
 * is added only when the visitor asks for it.
 */

export interface ReportContext {
  /** Address of the page: a path or a whole URL. Everything from "?" or "#" on is dropped. */
  address: string;
  toolName?: string | null;
  userAgent: string;
  /** Window size in CSS pixels. */
  width: number;
  height: number;
  /** Site version, when the build has one. */
  version?: string | null;
}

const ASK_DID = "What did you do?";
const ASK_EXPECTED = "What did you expect, and what happened instead?";
const ERROR_LABEL = "Error text: ";

/** The path alone: no host, no search text and nothing after "#". */
export function pagePath(address: string): string {
  const path =
    address.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "").split(/[?#]/)[0] ??
    "";
  return path.startsWith("/") ? path : `/${path}`;
}

const BROWSERS: readonly (readonly [string, RegExp])[] = [
  // Order matters: Edge, Opera and Samsung Internet also say "Chrome", and Chrome also says "Safari".
  ["Edge", /\bEdg(?:e|A|iOS)?\/(\d+)/],
  ["Opera", /\b(?:OPR|OPT)\/(\d+)/],
  ["Samsung Internet", /\bSamsungBrowser\/(\d+)/],
  ["Firefox", /\b(?:Firefox|FxiOS)\/(\d+)/],
  ["Chrome", /\b(?:Chrome|CriOS)\/(\d+)/],
  ["Safari", /\bVersion\/(\d+)[^ ]* (?:Mobile\/\S+ )?Safari\//],
];

const SYSTEMS: readonly (readonly [string, RegExp])[] = [
  ["iOS", /\b(?:iPhone|iPad|iPod)\b/],
  ["Android", /\bAndroid\b/],
  ["Windows", /\bWindows\b/],
  ["ChromeOS", /\bCrOS\b/],
  ["macOS", /\bMac(?:intosh| OS X)\b/],
  ["Linux", /\bLinux\b/],
];

/** "Firefox 140 on Windows". Says "Unknown browser" or leaves the system out when the text does not tell. */
export function describeBrowser(userAgent: string): string {
  let browser = "Unknown browser";
  for (const [name, pattern] of BROWSERS) {
    const match = pattern.exec(userAgent);
    if (match) {
      browser = `${name} ${match[1]}`;
      break;
    }
  }
  const system = SYSTEMS.find(([, pattern]) => pattern.test(userAgent))?.[0];
  return system ? `${browser} on ${system}` : browser;
}

/** The text the visitor sees first. The two questions are theirs to answer; the lines below them are filled in. */
export function buildReport(context: ReportContext): string {
  const details = [
    `Page: ${pagePath(context.address)}`,
    context.toolName ? `Tool: ${context.toolName}` : null,
    `Browser: ${describeBrowser(context.userAgent)}`,
    `Window: ${Math.round(context.width)} x ${Math.round(context.height)}`,
    context.version ? `Site version: ${context.version}` : null,
  ].filter((line) => line !== null);
  return `${ASK_DID}\n\n\n${ASK_EXPECTED}\n\n\n${details.join("\n")}\n`;
}

/** Adds the error text as the last line, or takes it away again. What the visitor has written stays as it is. */
export function withErrorText(report: string, error: string | null): string {
  const at = report.lastIndexOf(`\n${ERROR_LABEL}`);
  const without = at < 0 ? report : report.slice(0, at + 1);
  if (!error) return without;
  return `${without}${without.endsWith("\n") ? "" : "\n"}${ERROR_LABEL}${error.replace(/\s+/g, " ").trim()}`;
}

interface ReportParts {
  steps: string;
  expected: string;
  page: string;
  browser: string;
  error: string;
}

/** Splits the edited text into the fields of the GitHub form. Text that fits no field goes with the first answer. */
export function splitReport(report: string): ReportParts {
  const parts: ReportParts = {
    steps: "",
    expected: "",
    page: "",
    browser: "",
    error: "",
  };
  const errorAt = report.lastIndexOf(`\n${ERROR_LABEL}`);
  if (errorAt >= 0)
    parts.error = report.slice(errorAt + 1 + ERROR_LABEL.length).trim();
  const lines = (errorAt >= 0 ? report.slice(0, errorAt) : report).split(
    /\r?\n/,
  );
  let field: "steps" | "expected" = "steps";
  const kept = { steps: [] as string[], expected: [] as string[] };
  const browser: string[] = [];
  for (const line of lines) {
    if (line.trim() === ASK_DID) field = "steps";
    else if (line.trim() === ASK_EXPECTED) field = "expected";
    else if (!parts.page && line.startsWith("Page: "))
      parts.page = line.slice(6).trim();
    else if (line.startsWith("Browser: ")) browser.push(line.slice(9).trim());
    else if (/^(?:Window|Site version): /.test(line)) browser.push(line.trim());
    else if (/^Tool: /.test(line))
      parts.page = `${parts.page} (${line.slice(6).trim()})`.trim();
    else kept[field].push(line);
  }
  parts.steps = kept.steps.join("\n").trim();
  parts.expected = kept.expected.join("\n").trim();
  parts.browser = browser.filter(Boolean).join(", ");
  return parts;
}

export interface ReportLink {
  url: string;
  /** True when the text did not fit into a link and its end was left out. */
  cut: boolean;
}

/** Links longer than this are refused by some mail apps and servers. Neither GitHub nor the mail standard gives a number. */
const MAX_MAIL_LINK = 1800;
const MAX_ISSUE_LINK = 6000;

/** Half of a surrogate pair cannot be put into a link, so it becomes the usual replacement character. */
const characters = (text: string) =>
  Array.from(text, (c) =>
    c.length === 1 && /[\ud800-\udfff]/.test(c) ? "\ufffd" : c,
  );
const wellFormed = (text: string) => characters(text).join("");

/** The longest start of `text` for which `build` stays within `max`, without cutting a character in half. */
function longestThatFits(
  text: string,
  build: (text: string) => string,
  max: number,
): string {
  const chars = characters(text);
  if (build(chars.join("")).length <= max) return chars.join("");
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (build(chars.slice(0, middle).join("")).length <= max) low = middle;
    else high = middle - 1;
  }
  return chars.slice(0, low).join("");
}

/** Opens the bug form in the visitor's GitHub account. The names are the field ids in .github/ISSUE_TEMPLATE/bug_report.yml. */
export function issueLink(
  repo: string,
  report: string,
  max = MAX_ISSUE_LINK,
): ReportLink {
  const parts = splitReport(report);
  const build = (fields: ReportParts) => {
    const named = {
      tool: fields.page,
      steps: fields.steps,
      expected: fields.expected,
      browser: fields.browser,
      console: fields.error,
    };
    const query = Object.entries(named)
      .filter(([, value]) => value)
      .map(
        ([name, value]) =>
          `&${name}=${encodeURIComponent(wellFormed(value))}`,
      )
      .join("");
    return `${repo}/issues/new?template=bug_report.yml${query}`;
  };
  const fitted = { ...parts };
  // The error text goes first, then the end of what was written, the longest answer before the other.
  fitted.error = longestThatFits(
    fitted.error,
    (error) => build({ ...fitted, error }),
    max,
  );
  const order = (["steps", "expected", "browser", "page"] as const).toSorted(
    (a, b) => parts[b].length - parts[a].length,
  );
  for (const field of order)
    fitted[field] = longestThatFits(
      fitted[field],
      (text) => build({ ...fitted, [field]: text }),
      max,
    );
  return {
    url: build(fitted),
    cut: (Object.keys(parts) as (keyof ReportParts)[]).some(
      (key) => fitted[key] !== wellFormed(parts[key]),
    ),
  };
}

/** Opens a filled-in message in the visitor's own mail app. */
export function mailLink(
  address: string,
  report: string,
  max = MAX_MAIL_LINK,
): ReportLink {
  const build = (text: string) =>
    `mailto:${address}?subject=${encodeURIComponent("Problem on Toolwright")}&body=${encodeURIComponent(wellFormed(text).replace(/\r?\n/g, "\r\n"))}`;
  if (build(report).length <= max) return { url: build(report), cut: false };
  const withoutError = withErrorText(report, null);
  const error = splitReport(report).error;
  if (build(withoutError).length <= max)
    return {
      url: build(
        withErrorText(
          withoutError,
          longestThatFits(
            error,
            (text) => build(withErrorText(withoutError, text)),
            max,
          ),
        ),
      ),
      cut: true,
    };
  return { url: build(longestThatFits(withoutError, build, max)), cut: true };
}
