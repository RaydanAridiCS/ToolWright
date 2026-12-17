import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildReport,
  describeBrowser,
  issueLink,
  mailLink,
  pagePath,
  splitReport,
  withErrorText,
} from "../src/problem-report";

const FIREFOX =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";
const context = {
  address: "https://toolwright.com/tools/merge-pdf",
  toolName: "Merge PDF",
  userAgent: FIREFOX,
  width: 1280,
  height: 720.4,
};
const REPO = "https://github.com/example/repo";
const MARKER = "MARKER-private-input";

describe("pagePath", () => {
  it("keeps the path and drops the host, the search text and everything after #", () => {
    expect(pagePath("https://toolwright.com/tools/json-formatter#s=abc")).toBe(
      "/tools/json-formatter",
    );
    expect(pagePath("/tools?q=secret#x")).toBe("/tools");
    expect(pagePath("http://localhost:3000")).toBe("/");
    expect(pagePath("https://toolwright.com#s=abc/def")).toBe("/");
    expect(pagePath("")).toBe("/");
  });
});

describe("describeBrowser", () => {
  it.each([
    [FIREFOX, "Firefox 140 on Windows"],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
      "Chrome 142 on Windows",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0",
      "Edge 142 on Windows",
    ],
    [
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 OPR/124.0.0.0",
      "Opera 124 on Linux",
    ],
    [
      "Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
      "Samsung Internet 28 on Android",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
      "Safari 26 on macOS",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
      "Safari 18 on iOS",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.0.0 Mobile/15E148 Safari/604.1",
      "Chrome 142 on iOS",
    ],
    [
      "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      "Chrome 140 on ChromeOS",
    ],
    ["", "Unknown browser"],
  ])("%s", (userAgent, expected) => {
    expect(describeBrowser(userAgent)).toBe(expected);
  });
});

describe("buildReport", () => {
  it("asks two questions and fills in the rest", () => {
    expect(buildReport(context)).toBe(
      "What did you do?\n\n\nWhat did you expect, and what happened instead?\n\n\nPage: /tools/merge-pdf\nTool: Merge PDF\nBrowser: Firefox 140 on Windows\nWindow: 1280 x 720\n",
    );
  });

  it("adds the site version when there is one, and leaves the tool out on other pages", () => {
    const report = buildReport({
      ...context,
      address: "/about",
      toolName: null,
      version: "1.4.0",
    });
    expect(report).toContain("Site version: 1.4.0");
    expect(report).not.toContain("Tool:");
  });

  it("never contains the part of the address after ? or #", () => {
    const report = buildReport({
      ...context,
      address: `https://toolwright.com/tools/json-formatter?q=${MARKER}#s=${MARKER}`,
    });
    expect(report).not.toContain(MARKER);
    for (const link of [
      issueLink(REPO, report),
      mailLink("hello@example.com", report),
    ])
      expect(decodeURIComponent(link.url)).not.toContain(MARKER);
  });
});

describe("withErrorText", () => {
  it("adds the message as one line and takes it away again, keeping what was written", () => {
    const written = buildReport(context).replace(
      "What did you do?\n",
      "What did you do?\nI merged two files.",
    );
    const added = withErrorText(
      written,
      "made-up.pdf does not look\nlike a PDF file",
    );
    expect(added).toContain(
      "Error text: made-up.pdf does not look like a PDF file",
    );
    expect(withErrorText(added, "another message")).toContain(
      "Error text: another message",
    );
    expect(withErrorText(added, "another message")).not.toContain(
      "made-up.pdf",
    );
    expect(withErrorText(added, null)).toBe(written);
  });
});

describe("issueLink", () => {
  const answered = buildReport(context)
    .replace(
      "What did you do?\n",
      "What did you do?\nMerged A & B, 100% sure #1",
    )
    .replace("instead?\n", "instead?\nOne file. مرحبا");

  it("fills in the fields of the bug form", () => {
    const { url, cut } = issueLink(REPO, withErrorText(answered, "It failed"));
    const query = new URL(url).searchParams;
    expect(cut).toBe(false);
    expect(url.startsWith(`${REPO}/issues/new?template=bug_report.yml&`)).toBe(
      true,
    );
    expect(Object.fromEntries(query)).toEqual({
      template: "bug_report.yml",
      tool: "/tools/merge-pdf (Merge PDF)",
      steps: "Merged A & B, 100% sure #1",
      expected: "One file. مرحبا",
      browser: "Firefox 140 on Windows, Window: 1280 x 720",
      console: "It failed",
    });
  });

  it("uses only field names that exist in the form", () => {
    const form = readFileSync(
      join(
        import.meta.dirname,
        "../../../.github/ISSUE_TEMPLATE/bug_report.yml",
      ),
      "utf8",
    );
    const ids = [...form.matchAll(/^\s+id: (\w+)$/gm)].map((m) => m[1]);
    const names = [
      ...new URL(
        issueLink(REPO, withErrorText(answered, "It failed")).url,
      ).searchParams.keys(),
    ].filter((name) => name !== "template");
    for (const name of names) expect(ids).toContain(name);
  });

  it("sends nothing the visitor has deleted, and keeps text that fits no field", () => {
    const edited = "Just this sentence.\nAnd another.";
    expect(
      Object.fromEntries(new URL(issueLink(REPO, edited).url).searchParams),
    ).toEqual({ template: "bug_report.yml", steps: edited });
    expect(issueLink(REPO, "").url).toBe(
      `${REPO}/issues/new?template=bug_report.yml`,
    );
  });

  it("keeps the link short: the error text is cut before anything the visitor wrote", () => {
    const { url, cut } = issueLink(
      REPO,
      withErrorText(answered, "x".repeat(20_000)),
    );
    expect(cut).toBe(true);
    expect(url.length).toBeLessThanOrEqual(6000);
    expect(new URL(url).searchParams.get("steps")).toBe(
      "Merged A & B, 100% sure #1",
    );
    const long = issueLink(REPO, answered.replace("Merged", "😀".repeat(5000)));
    expect(long.cut).toBe(true);
    expect(long.url.length).toBeLessThanOrEqual(6000);
    expect(new URL(long.url).searchParams.get("browser")).toContain(
      "Firefox 140",
    );
  });

  it("copes with a broken character", () => {
    expect(() => issueLink(REPO, "half a character \ud800")).not.toThrow();
    expect(() =>
      mailLink("hello@example.com", "half a character \ud800"),
    ).not.toThrow();
  });
});

describe("mailLink", () => {
  it("puts the whole report in the message", () => {
    const { url, cut } = mailLink("hello@example.com", buildReport(context));
    expect(cut).toBe(false);
    expect(
      url.startsWith(
        "mailto:hello@example.com?subject=Problem%20on%20Toolwright&body=",
      ),
    ).toBe(true);
    expect(
      decodeURIComponent(url.split("&body=")[1]!).replace(/\r\n/g, "\n"),
    ).toBe(buildReport(context));
  });

  it("cuts the error text first, then the end of the report", () => {
    const report = buildReport(context).replace(
      "What did you do?\n",
      "What did you do?\nMerged two files.",
    );
    const first = mailLink(
      "hello@example.com",
      withErrorText(report, "y".repeat(5000)),
    );
    expect(first.cut).toBe(true);
    expect(first.url.length).toBeLessThanOrEqual(1800);
    expect(decodeURIComponent(first.url)).toContain("Window: 1280 x 720");
    const second = mailLink(
      "hello@example.com",
      `${"z".repeat(5000)}\n${report}`,
    );
    expect(second.cut).toBe(true);
    expect(second.url.length).toBeLessThanOrEqual(1800);
  });
});

describe("splitReport", () => {
  it("reads Windows line endings and an empty report", () => {
    expect(
      splitReport("What did you do?\r\nOpened it\r\nPage: /x\r\n"),
    ).toMatchObject({ steps: "Opened it", page: "/x" });
    expect(splitReport("")).toEqual({
      steps: "",
      expected: "",
      page: "",
      browser: "",
      error: "",
    });
  });
});
