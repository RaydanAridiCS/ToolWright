import { describe, expect, it } from "vitest";
import { generateJwt, decodeJwt, verifyJwtHmac } from "@toolwright/core/jwt";
import { testRegex, replaceRegex } from "@toolwright/core/regex";
import { explainCron, nextRuns } from "@toolwright/core/cron";
import { base64Encode, base64Decode, utf8ToBytes } from "@toolwright/core/encoding";
import { getGuide, type Guide, type GuideBlock } from "../src/content/guides";

function guideOrThrow(slug: string): Guide {
  const guide = getGuide(slug);
  if (!guide) throw new Error(`Missing guide: ${slug}`);
  return guide;
}

function guideText(guide: Guide): string {
  const parts: string[] = [guide.seoTitle, guide.h1, guide.seoDescription, guide.answer];
  for (const section of guide.sections) {
    parts.push(section.heading);
    for (const block of section.blocks) {
      if (block.type === "p" || block.type === "tool") parts.push(block.text);
      else if (block.type === "ul" || block.type === "ol") parts.push(...block.items);
      else if (block.type === "table") {
        parts.push(block.caption, ...block.head, ...block.rows.flat());
      }
    }
  }
  for (const f of guide.faq) parts.push(f.question, f.answer);
  return parts.join("\n");
}

function guideTableByCaption(guide: Guide, caption: string): Extract<GuideBlock, { type: "table" }> {
  for (const section of guide.sections) {
    for (const block of section.blocks) {
      if (block.type === "table" && block.caption === caption) return block;
    }
  }
  throw new Error(`Missing table "${caption}" in guide ${guide.slug}`);
}

describe("developer guide worked examples", () => {
  it("matches the JWT guide token, decoded times and HMAC verification", async () => {
    const guide = guideOrThrow("how-to-read-a-jwt-safely");
    const text = guideText(guide);
    const segmentTable = guideTableByCaption(guide, "What each segment of the example JWT decodes to");

    const gen = await generateJwt({
      algorithm: "HS256",
      payload: { sub: "user_42", role: "editor", iat: 1796947200, exp: 1796950800 },
      secret: "example-secret-do-not-use",
    });
    expect(gen.token).toBe(
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzQyIiwicm9sZSI6ImVkaXRvciIsImlhdCI6MTc5Njk0NzIwMCwiZXhwIjoxNzk2OTUwODAwfQ.Ka05kgRUG_8DhtsRf8nRWJk7bjefZjMVFQNXg2G2JCE",
    );
    const [headerSeg, , sigSeg] = gen.token.split(".");
    expect(text).toContain(gen.token);
    expect(text).toContain("example-secret-do-not-use");
    expect(text).toContain("wrong-secret");

    const decoded = decodeJwt(gen.token, new Date("2026-12-11T00:00:00Z"));
    expect(decoded.header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(decoded.payload).toEqual({ sub: "user_42", role: "editor", iat: 1796947200, exp: 1796950800 });
    expect(decoded.times).toEqual({ iat: "2026-12-11T00:00:00.000Z", exp: "2026-12-11T01:00:00.000Z", nbf: undefined });
    expect(decoded.expired).toBe(false);
    expect(await verifyJwtHmac(gen.token, "example-secret-do-not-use")).toBe(true);
    expect(await verifyJwtHmac(gen.token, "wrong-secret")).toBe(false);

    expect(segmentTable.rows[0]?.[1]).toBe(headerSeg);
    expect(segmentTable.rows[0]?.[2]).toContain(JSON.stringify(decoded.header));
    expect(segmentTable.rows[1]?.[2]).toBe(JSON.stringify(decoded.payload));
    expect(segmentTable.rows[2]?.[1]).toBe(sigSeg);
    expect(text).toContain(`iat 1796947200 decodes to ${decoded.times.iat}`);
    expect(text).toContain(`exp 1796950800 decodes to ${decoded.times.exp}`);
  });

  it("matches all ten worked patterns in the Regex guide", () => {
    const guide = guideOrThrow("regex-cheat-sheet-for-javascript");
    const table = guideTableByCaption(guide, "Ten JavaScript regex patterns and their verified matches");

    const cases: { pattern: string; flags: string; text: string; expected: string[]; replacement?: string; replaced?: string }[] = [
      { pattern: "(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})", flags: "g", text: "Released on 2026-12-11 and 2027-01-05.", expected: ["2026-12-11", "2027-01-05"] },
      { pattern: "[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+", flags: "gi", text: "Contact ada@example.com or grace.hopper@navy.mil.", expected: ["ada@example.com", "grace.hopper@navy.mil"] },
      { pattern: "(?<=\\$)\\d+(?:\\.\\d{2})?", flags: "g", text: "Items cost $12.50, €9.00 and $4.", expected: ["12.50", "4"] },
      { pattern: "\\b\\d+\\b(?!%)", flags: "g", text: "50% off, 25 items, 100%, 8 left", expected: ["25", "8"] },
      { pattern: "\\b(\\w+)\\s+\\1\\b", flags: "gi", text: "Check the the config before deploy.", expected: ["the the"] },
      { pattern: "#(?:[0-9a-fA-F]{3}){1,2}\\b", flags: "g", text: "Palette: #fff, #1a2b3c, #12.", expected: ["#fff", "#1a2b3c"] },
      { pattern: "\\bv?(?<major>\\d+)\\.(?<minor>\\d+)\\.(?<patch>\\d+)\\b", flags: "g", text: "Upgrade v1.4.2 to 2.0.0.", expected: ["v1.4.2", "2.0.0"] },
      { pattern: "^##\\s+(.+)$", flags: "gm", text: "# Title\n## Setup\nBody\n## Usage", expected: ["## Setup", "## Usage"] },
      { pattern: "\\p{L}+", flags: "gu", text: "café naïve 123 résumé", expected: ["café", "naïve", "résumé"] },
      { pattern: "(\\w+),\\s*(\\w+)", flags: "g", text: "Lovelace, Ada; Hopper, Grace", expected: ["Lovelace, Ada", "Hopper, Grace"], replacement: "$2 $1", replaced: "Ada Lovelace; Grace Hopper" },
    ];
    expect(table.rows).toHaveLength(cases.length);
    for (const [index, c] of cases.entries()) {
      const r = testRegex(c.pattern, c.flags, c.text);
      expect(r.ok, c.pattern).toBe(true);
      if (r.ok) expect(r.matches.map((m) => m.match), c.pattern).toEqual(c.expected);
      const row = table.rows[index]!;
      const patternCell = row[1]!;
      const sampleCell = row[2]!;
      const outputCell = row[3]!;
      expect(sampleCell, c.pattern).toBe(c.text.replace(/\n/g, "\\n"));
      if (c.replacement && c.replaced) {
        const rep = replaceRegex(c.pattern, c.flags, c.text, c.replacement);
        expect(rep).toEqual({ ok: true, output: c.replaced });
        expect(patternCell, c.pattern).toBe(`/${c.pattern}/${c.flags} with replacement ${c.replacement}`);
        expect(outputCell, c.pattern).toBe(`Result: ${c.replaced}`);
      } else {
        expect(patternCell, c.pattern).toBe(`/${c.pattern}/${c.flags}`);
        expect(outputCell, c.pattern).toContain(`Matches: ${c.expected.join(", ")}`);
      }
    }
  });

  it("matches all twenty schedules in the Cron guide", () => {
    const guide = guideOrThrow("cron-syntax-with-examples");
    const text = guideText(guide);
    const table = guideTableByCaption(guide, "Twenty common five-field cron schedules");

    const schedules: [string, string][] = [
      ["* * * * *", "Every minute"],
      ["*/5 * * * *", "Every 5 minutes"],
      ["*/15 * * * *", "Every 15 minutes"],
      ["0 * * * *", "Every hour"],
      ["30 * * * *", "At 30 minutes past the hour"],
      ["0 */2 * * *", "On the hour, every 2 hours"],
      ["0 0 * * *", "At 00:00"],
      ["30 2 * * *", "At 02:30"],
      ["0 9 * * *", "At 09:00"],
      ["0 9,17 * * *", "At 09:00 and 17:00"],
      ["0 9-17 * * 1-5", "Every hour, between 09:00 and 17:00, Monday through Friday"],
      ["0 9 * * 1-5", "At 09:00, Monday through Friday"],
      ["0 0 * * 0", "At 00:00, only on Sunday"],
      ["0 18 * * 5", "At 18:00, only on Friday"],
      ["0 0 1 * *", "At 00:00, on day 1 of the month"],
      ["0 0 15 * *", "At 00:00, on day 15 of the month"],
      ["0 0 1 1,4,7,10 *", "At 00:00, on day 1 of the month, only in January, April, July, and October"],
      ["0 12 1 1 *", "At 12:00, on day 1 of the month, only in January"],
      ["0 0 13 * 5", "At 00:00, on day 13 of the month, and on Friday"],
      ["@hourly", "Every hour"],
    ];
    for (const [expr, expected] of schedules) {
      expect(explainCron(expr), expr).toBe(expected);
    }
    expect(table.rows).toEqual(schedules);

    const domDowRuns = nextRuns("0 0 13 * 5", 2, new Date("2026-12-11T00:00:00Z"), { utc: true }).map((d) => d.toISOString().slice(0, 16) + "Z");
    expect(domDowRuns).toEqual(["2026-12-13T00:00Z", "2026-12-18T00:00Z"]);
    expect(text).toContain("0 0 13 * 5");
    expect(text).toContain("2026-12-11T00:00Z");
    for (const run of domDowRuns) expect(text).toContain(run);
  });

  it("matches the Base64 guide encodings and byte lengths", () => {
    const guide = guideOrThrow("base64-explained");
    const text = guideText(guide);
    const table = guideTableByCaption(guide, "Verified UTF-8 byte lengths and Base64 outputs from Toolwright");

    const rows: [string, number, string][] = [
      ["Man", 3, "TWFu"],
      ["Ma", 2, "TWE="],
      ["M", 1, "TQ=="],
      ["café", 5, "Y2Fmw6k="],
    ];
    expect(table.rows).toHaveLength(rows.length);
    for (const [index, [input, bytes, encoded]] of rows.entries()) {
      expect(utf8ToBytes(input).length, input).toBe(bytes);
      expect(base64Encode(input), input).toBe(encoded);
      expect(table.rows[index]?.slice(0, 3), input).toEqual([input, String(bytes), encoded]);
    }

    const urlSample = "subjects?_d=1>>>??";
    const standard = base64Encode(urlSample);
    const urlSafeNoPad = base64Encode(urlSample, { urlSafe: true, padding: false });
    expect(standard).toBe("c3ViamVjdHM/X2Q9MT4+Pj8/");
    expect(urlSafeNoPad).toBe("c3ViamVjdHM_X2Q9MT4-Pj8_");
    expect(base64Decode(urlSafeNoPad)).toBe(urlSample);
    expect(text).toContain(urlSample);
    expect(text).toContain(standard);
    expect(text).toContain(urlSafeNoPad);
  });
});
