import { describe, expect, it } from "vitest";
import { REPAIRS, checkCues, countCharacters, findLosses, formatTime, parseSubtitles, parseTime, plainText, shiftTimes, stretchTimes, writePlain, writeSrt, writeVtt, type Cue, type SubtitleLimits } from "../src/subtitles";

const cue = (start: number, end: number, text = "x", id = start): Cue => ({ id, start, end, text });
const LIMITS: SubtitleLimits = { shortest: 1000, longest: 7000, speed: 20, width: 42 };
const times = (cues: readonly Cue[]) => cues.map((c) => [c.start, c.end]);

const SRT = "1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i>\r\nTom & Jerry <3\r\n\r\n2\r\n01:02:03,004 --> 01:02:05,000\r\nمرحبا، كيف الحال؟\r\nשלום \u200f(2)\r\n\r\n";

describe("times", () => {
  it("reads the ways in which people write a time", () => {
    expect(["01:10", "00:01:10,5", "1:02:03.250", "70.5", "70", "-1,5", "−00:00:02", " 0 ", ".5", "100:00:00.000"].map(parseTime)).toEqual([70_000, 70_500, 3_723_250, 70_500, 70_000, -1500, -2000, 0, 500, 360_000_000]);
    for (const text of ["", "abc", "1:2:3:4", "1:", "12:34:56:7", "--1", "1e3"]) expect(parseTime(text)).toBeNull();
  });
  it("writes a time for each format, also below zero", () => {
    expect(formatTime(3_723_004, "srt")).toBe("01:02:03,004");
    expect(formatTime(-1500, "vtt")).toBe("-00:00:01.500");
    expect(formatTime(360_000_000, "srt")).toBe("100:00:00,000");
    for (const ms of [0, 1, 999, 59_999, 3_599_999, -61_001]) expect(parseTime(formatTime(ms, "srt"))).toBe(ms);
  });
});

describe("parseSubtitles, SRT", () => {
  it("reads times, lines and right-to-left text", () => {
    const { format, cues, wrongNumbers } = parseSubtitles(`\uFEFF${SRT}`);
    expect({ format, wrongNumbers }).toEqual({ format: "srt", wrongNumbers: 0 });
    expect(times(cues)).toEqual([[1000, 2500], [3_723_004, 3_725_000]]);
    expect(cues[1]?.text).toBe("مرحبا، كيف الحال؟\nשלום \u200f(2)");
    expect(writeSrt({ format, cues })).toBe(SRT);
  });
  it("reads files with missing numbers, missing gaps, extra gaps and points in the times", () => {
    const { cues, wrongNumbers } = parseSubtitles("00:00:01.000 --> 00:00:02.000\nfirst\n7\n00:00:03,000-->00:00:04,000\n\n\nsecond\n\nstill second\n\n\n3\n0:5,5 --> 0:06\n1984\n\n4\n00:00:07,000 --> 00:00:08,000 X1:10 X2:20\n");
    expect(cues.map((c) => c.text)).toEqual(["first", "second\n\nstill second", "1984", ""]);
    expect(times(cues)).toEqual([[1000, 2000], [3000, 4000], [5500, 6000], [7000, 8000]]);
    expect(cues[3]?.settings).toBe("X1:10 X2:20");
    // None, then 7, then 3. The 4 follows the 3.
    expect(wrongNumbers).toBe(3);
    expect(parseSubtitles(SRT.replace("\n2\r", "\n5\r")).wrongNumbers).toBe(1);
  });
  it("finds nothing in a text without times", () => {
    expect(parseSubtitles("Dear Sir\n1\n2").cues).toEqual([]);
  });
});

const VTT = `WEBVTT - Talk
Language: ar

NOTE made by hand

STYLE
::cue(.loud) { color: red }

REGION
id:top

intro
00:01.000 --> 00:02.500 line:0 align:start
<v Ada>Hi &amp; <c.loud>welcome</c> &lt;3</v>

NOTE second part

00:00:03.000 --> 00:00:04.000
<00:00:03.500>two <i>lines</i>
مرحبا&rlm;
`;

describe("parseSubtitles, WebVTT", () => {
  const file = parseSubtitles(VTT);
  it("reads cues, names, settings and the other blocks", () => {
    expect(file.head).toBe("- Talk\nLanguage: ar");
    expect(file.blocks.map((b) => [b.kind, b.before])).toEqual([["note", 0], ["style", 0], ["region", 0], ["note", 1]]);
    expect(file.cues.map(({ start, end, name, settings, text }) => ({ start, end, name, settings, text }))).toEqual([
      { start: 1000, end: 2500, name: "intro", settings: "line:0 align:start", text: "<v Ada>Hi & <c.loud>welcome</c> <3</v>" },
      { start: 3000, end: 4000, name: undefined, settings: undefined, text: "<00:00:03.500>two <i>lines</i>\nمرحبا\u200f" },
    ]);
  });
  it("writes the same file again, with hours in every time", () => {
    expect(writeVtt(file)).toBe(VTT.replace("00:01.000 --> 00:02.500", "00:00:01.000 --> 00:00:02.500"));
  });
  it("keeps notes next to their cue when cues are taken out, and styles at the top", () => {
    const out = writeVtt({ ...file, cues: file.cues.slice(1) });
    expect(out.indexOf("STYLE")).toBeLessThan(out.indexOf("-->"));
    expect(out).toContain("NOTE second part\n\n00:00:03.000");
    expect(writeVtt({ ...file, cues: file.cues.slice(0, 1) })).toMatch(/<\/v>\n\nNOTE second part\n$/);
  });
  it("lists what SRT cannot hold, and drops nothing else", () => {
    expect(findLosses(file, "srt").map((l) => [l.kind, l.count, l.example])).toEqual([
      ["notes", 2, "made by hand"],
      ["styles", 1, "::cue(.loud) { color: red }"],
      ["regions", 1, "id:top"],
      ["head", 1, "- Talk"],
      ["names", 1, "intro"],
      ["positions", 1, "line:0 align:start"],
      ["speakers", 1, "Ada"],
      ["classes", 1, "<c.loud>"],
      ["word-times", 1, "<00:00:03.500>"],
    ]);
    expect(findLosses(file, "vtt")).toEqual([]);
    expect(writeSrt(file)).toBe("1\r\n00:00:01,000 --> 00:00:02,500\r\nHi & welcome <3\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\ntwo <i>lines</i>\r\nمرحبا\u200f\r\n\r\n");
  });
  it("reads files that leave out empty lines", () => {
    expect(parseSubtitles("WEBVTT\n00:01.000 --> 00:02.000\na\n00:03.000 --> 00:04.000\nb").cues.map((c) => c.text)).toEqual(["a", "b"]);
    expect(parseSubtitles("WEBVTT\nKind: captions\n\n1\n00:01.000 --> 00:02.000\na").cues).toHaveLength(1);
  });
});

describe("from SRT to WebVTT", () => {
  it("lists tags and codes that WebVTT cannot hold", () => {
    const file = parseSubtitles('1\n00:00:01,000 --> 00:00:02,000\n{\\an8}<font color="red">Up</font> <I>there</I> --> <s>x</s>');
    expect(findLosses(file, "vtt").map((l) => l.kind)).toEqual(["codes", "fonts", "strike"]);
    expect(writeVtt(file)).toBe("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nUp <i>there</i> --&gt; x\n");
  });
  it("keeps every time and line there and back, also right-to-left text", () => {
    let seed = 11;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pool = ["Hello", "مرحبا بكم", "שלום", "<i>so</i>", "a & b", "&amp;", "&lt;b&gt;", "x < y > z", "-->", "- نعم؟", "42", "\u200fקטן\u200e", "é…", "<b>لا</b>", "  gap  ", "&nbsp;", "日本語", "<3", "NOTE this", "STYLE", "WEBVTT"];
    for (let round = 0; round < 2000; round++) {
      let at = random(5000);
      const cues = Array.from({ length: 1 + random(6) }, (_, id): Cue => {
        const start = at;
        at += 1 + random(4_000_000);
        const text = Array.from({ length: random(4) }, () => Array.from({ length: 1 + random(3) }, () => pool[random(pool.length)]).join(" ")).join("\n");
        return cue(start, at, text, id);
      });
      const srt = writeSrt({ format: "srt", cues });
      const first = parseSubtitles(srt);
      const vtt = writeVtt(first);
      const second = parseSubtitles(vtt);
      expect(second.format).toBe("vtt");
      expect(findLosses(second, "srt")).toEqual([]);
      expect(second.cues.map(({ start, end, text }) => ({ start, end, text }))).toEqual(cues.map(({ start, end, text }) => ({ start, end, text })));
      expect(writeSrt(second)).toBe(srt);
      expect(writeVtt(second)).toBe(vtt);
    }
  });
});

describe("writePlain", () => {
  it("writes the words of each cue in one line", () => {
    expect(writePlain([cue(0, 1, "<i>one</i>\n two"), cue(1, 2, ""), cue(2, 3, "<v Bob>مرحبا</v>")])).toBe("one two\nمرحبا\n");
  });
});

describe("moving times", () => {
  it("shifts, and keeps times below zero as they are", () => {
    const cues = shiftTimes([cue(1000, 2000), cue(5000, 6000)], -1500);
    expect(times(cues)).toEqual([[-500, 500], [3500, 4500]]);
    expect(times(shiftTimes(cues, 1500))).toEqual([[1000, 2000], [5000, 6000]]);
  });
  it("stretches between two points against known times", () => {
    // The first line should start at 00:01:10 and the last one at 01:20:00.
    const file = [cue(60_000, 62_000), cue(2_430_000, 2_431_000), cue(4_800_000, 4_803_000)];
    const out = stretchTimes(file, { from: 60_000, to: 70_000 }, { from: 4_800_000, to: 4_800_000 });
    // 4,730 seconds take the place of 4,740. The middle, 2,370 seconds after the first point, is 2,365 seconds after it now.
    expect(out.map((c) => c.start)).toEqual([70_000, 2_435_000, 4_800_000]);
    expect(out[0]?.end).toBe(Math.round(70_000 + (2000 * 4730) / 4740));
    // From 25 to 23.976 pictures a second.
    const film = stretchTimes([cue(0, 1000), cue(3_600_000, 3_601_000)], { from: 0, to: 0 }, { from: 23_976, to: 25_000 });
    expect(film[1]?.start).toBe(Math.round((3_600_000 * 25_000) / 23_976));
  });
  it("refuses two points that say nothing or turn the order round", () => {
    expect(() => stretchTimes([], { from: 5, to: 1 }, { from: 5, to: 9 })).toThrow(RangeError);
    expect(() => stretchTimes([], { from: 0, to: 10 }, { from: 5, to: 9 })).toThrow(RangeError);
    expect(() => stretchTimes([], { from: 0, to: 9 }, { from: 5, to: 9 })).toThrow(RangeError);
  });
});

describe("checkCues", () => {
  const check = (...cues: Cue[]) => [...checkCues(cues, LIMITS)];
  it("finds nothing in good cues", () => {
    expect(check(cue(0, 2000, "Hello"), cue(2000, 4000, "there"))).toEqual([]);
  });
  it("names every problem", () => {
    expect(check(cue(-500, 1000))).toEqual([[0, ["below-zero"]]]);
    expect(check(cue(2000, 1000))).toEqual([[0, ["backwards"]]]);
    expect(check(cue(5000, 7000), cue(1000, 3000))).toEqual([[1, ["order"]]]);
    expect(check(cue(1000, 3000), cue(2999, 5000))).toEqual([[1, ["overlap"]]]);
    expect(check(cue(0, 2000, "<i> </i>"))).toEqual([[0, ["empty"]]]);
    expect(check(cue(0, 2000, "a\n\nb"))).toEqual([[0, ["blank-line"]]]);
    expect(check(cue(0, 999), cue(1000, 8001))).toEqual([[0, ["short"]], [1, ["long"]]]);
    expect(check(cue(0, 1000, "x".repeat(20)))).toEqual([]);
    expect(check(cue(0, 1000, "x".repeat(21)))).toEqual([[0, ["fast"]]]);
    expect(check(cue(0, 5000, `<b>${"x".repeat(42)}</b>`))).toEqual([]);
    expect(check(cue(0, 5000, "x".repeat(43)))).toEqual([[0, ["wide"]]]);
  });
  it("does not count marks that sit on a letter", () => {
    expect(countCharacters("مُحَمَّد")).toBe(4);
    expect(countCharacters("e\u0301\u200f")).toBe(1);
    expect(countCharacters("👍🏽")).toBe(2);
  });
});

describe("REPAIRS", () => {
  it("repairs what it names and nothing else", () => {
    const messy = [cue(5000, 7000, "c", 0), cue(1000, 6000, "a", 1), cue(2000, 3000, " \n<i></i>", 2), cue(3000, 4000, "b\n\nB", 3), cue(-2000, -1000, "gone", 4), cue(-500, 900, "cut", 5)];
    const steps = REPAIRS["below-zero"](REPAIRS["blank-line"](REPAIRS.overlap(REPAIRS.order(REPAIRS.empty(messy)))));
    expect(steps.map((c) => [c.text, c.start, c.end])).toEqual([["cut", 0, 900], ["a", 1000, 3000], ["b\nB", 3000, 4000], ["c", 5000, 7000]]);
    expect(checkCues(steps, { ...LIMITS, shortest: 0 }).size).toBe(0);
    expect(messy[0]).toEqual(cue(5000, 7000, "c", 0));
  });
  it("leaves two cues alone that start together", () => {
    const both = [cue(0, 2000, "a", 0), cue(0, 3000, "b", 1)];
    expect(REPAIRS.overlap(both)).toEqual(both);
  });
});

describe("plainText", () => {
  it("takes out tags and keeps signs that only look like them", () => {
    expect(plainText("<i>a</i> <3 x<y> {\\an8}{b} <00:00:01.000>c")).toBe("a <3 x<y> {b} c");
  });
});
