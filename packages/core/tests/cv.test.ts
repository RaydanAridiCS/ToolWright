import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import {
  CV_LIMITS,
  addEntry,
  addPair,
  buildCvPdf,
  clearCv,
  cvDirection,
  cvFileName,
  cvLink,
  emptyCv,
  isEmptyCv,
  parseCv,
  sampleCv,
  serializeCv,
  type Cv,
  type CvEntry,
  type CvKind,
  type CvSection,
} from "../src/cv";
import {
  fontsFromDisk,
  readBack,
  readGlyphs,
  readItems,
  shownLeftToRight,
} from "./pdf-read-back";

/** Git-ignored folder for PDFs a person checks by hand. */
const SAMPLES = join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "test-results",
  "cv-samples",
);
const save = (name: string, data: Uint8Array) => {
  mkdirSync(SAMPLES, { recursive: true });
  writeFileSync(join(SAMPLES, name), data);
};
const build = (cv: Cv) => buildCvPdf(cv, { loadFont: fontsFromDisk });

/** The section with this kind. A type such as "work" | "education" holds both, so Extract finds none for "work" alone. */
type Of<K extends CvKind> = CvSection extends infer S ? (S extends { kind: infer Kinds } ? (K extends Kinds ? S : never) : never) : never;
function change<K extends CvKind>(cv: Cv, kind: K, part: Partial<Of<K>>): Cv {
  return { ...cv, sections: cv.sections.map((s) => (s.kind === kind ? ({ ...s, ...part } as CvSection) : s)) };
}
const section = <K extends CvKind>(cv: Cv, kind: K) =>
  cv.sections.find((s) => s.kind === kind) as unknown as Of<K>;

/** Every text of a page in the order in which the file holds it, with spaces made equal. */
const pagesOf = async (data: Uint8Array, pages: number) => {
  const out: string[] = [];
  for (let i = 1; i <= pages; i++)
    out.push((await readBack(data, i)).replace(/\s+/g, ""));
  return out;
};
const expectInOrder = (text: string, parts: string[]) => {
  let at = 0;
  for (const part of parts) {
    const found = text.indexOf(part.replace(/\s+/g, ""), at);
    expect(found, `${part} after position ${at}`).toBeGreaterThanOrEqual(at);
    at = found + 1;
  }
};
/** The printed texts of a CV in reading order. */
const reading = (cv: Cv): string[] =>
  [
    cv.name,
    cv.role,
    ...cv.sections.flatMap((s): string[] => {
      if (s.kind === "contact") return [s.title, s.email, s.phone, s.address];
      if ("text" in s)
        return [s.title, ...s.text.split("\n")];
      if ("entries" in s)
        return [
          s.title,
          ...s.entries.flatMap((e) => [
            e.title,
            e.place,
            e.from,
            e.to,
            ...e.text.split("\n"),
          ]),
        ];
      return [s.title, ...s.pairs.flatMap((p) => [p.name, p.value])];
    }),
  ].filter(Boolean);
/** The sample with more jobs, each with its own words, so that it needs two pages. */
const long = (language: "english" | "arabic", jobs = 9): Cv => {
  const cv = sampleCv(language);
  const [first] = section(cv, "work").entries as [CvEntry];
  return change(cv, "work", {
    entries: Array.from({ length: jobs }, (_, i) => ({
      ...first,
      id: i + 1,
      title: `${first.title} ${i + 1}`,
    })),
  });
};

describe("a CV as data", () => {
  it("reads back what it saved, in the same order", () => {
    const cv = {
      ...sampleCv("arabic"),
      layout: "classic" as const,
      pageSize: "Letter" as const,
      direction: "rtl" as const,
    };
    cv.sections.reverse();
    expect(parseCv(serializeCv(cv))).toEqual(cv);
    expect(parseCv(serializeCv(emptyCv()))).toEqual(emptyCv());
  });

  it("refuses other files and drops what it does not know", () => {
    for (const text of [
      "",
      "{",
      "[]",
      "null",
      '{"schema":"toolwright-invoice-v1","data":{}}',
    ])
      expect(() => parseCv(text)).toThrow(
        "This is not a CV that was saved with this page.",
      );
    expect(() => parseCv("x".repeat(CV_LIMITS.fileBytes + 1))).toThrow(
      "too large",
    );
    const many = serializeCv(
      change(emptyCv(), "work", {
        entries: Array.from({ length: 21 }, (_, i) => ({
          ...(section(emptyCv(), "work").entries[0] as CvEntry),
          id: i,
        })),
      }),
    );
    expect(() => parseCv(many)).toThrow(
      "This file has 21 entries in one section. This page works with up to 20.",
    );

    const cv = parseCv(
      JSON.stringify({
        schema: "toolwright-cv-v1",
        data: {
          name: 5,
          role: "x".repeat(900),
          pageSize: "A0",
          extra: 1,
          sections: [
            { kind: "photo" },
            null,
            { kind: "skills", title: "Tools", text: "SQL", more: 1 },
            { kind: "skills", text: "twice" },
          ],
        },
      }),
    );
    expect(cv).toMatchObject({
      name: "",
      pageSize: "A4",
      layout: "modern",
      direction: "auto",
    });
    expect(cv.role).toHaveLength(300);
    expect(cv).not.toHaveProperty("extra");
    expect(cv.sections[0]).toEqual({
      kind: "skills",
      title: "Tools",
      shown: true,
      text: "SQL",
    });
    // The kinds that the file does not have are there, and left out of the page.
    expect(cv.sections.map((s) => [s.kind, s.shown])).toEqual([
      ["skills", true],
      ["contact", false],
      ["summary", false],
      ["work", false],
      ["education", false],
      ["languages", false],
      ["links", false],
    ]);
  });

  it("adds entries with ids of their own, and clears the texts without the headings", () => {
    expect(addEntry(addEntry([])).map(({ id }) => id)).toEqual([1, 2]);
    expect(addPair([{ id: 7, name: "", value: "" }])[1]?.id).toBe(8);
    const cleared = clearCv(sampleCv("arabic"));
    expect(isEmptyCv(cleared)).toBe(true);
    expect(cleared.sections.map(({ title }) => title)).toEqual(
      sampleCv("arabic").sections.map(({ title }) => title),
    );
    expect(isEmptyCv({ ...emptyCv(), name: "A" })).toBe(false);
  });

  it("runs the way its headings do, unless told otherwise", () => {
    expect(cvDirection(sampleCv("english"))).toBe("ltr");
    expect(cvDirection(sampleCv("arabic"))).toBe("rtl");
    expect(cvDirection({ ...sampleCv("arabic"), direction: "ltr" })).toBe(
      "ltr",
    );
    expect(cvDirection({ ...emptyCv(), name: "דנה" })).toBe("rtl");
    expect(cvDirection(emptyCv())).toBe("ltr");
  });

  it("names the file after the person", () => {
    expect(cvFileName(sampleCv("english"))).toBe("Mira-Talvane-CV");
    expect(cvFileName({ ...emptyCv(), name: " ../ليان\\السروجي:* " })).toBe(
      "ليان-السروجي-CV",
    );
    expect(cvFileName(emptyCv())).toBe("CV");
  });

  it("makes links of web and mail addresses only", () => {
    expect(cvLink("example.com/mira")).toBe("https://example.com/mira");
    expect(cvLink("http://example.com/a(b)?c=d")).toBe(
      "http://example.com/a%28b%29?c=d",
    );
    expect(cvLink(" mira@example.com ")).toBe("mailto:mira@example.com");
    for (const text of [
      "",
      "Oakmere",
      "javascript:alert(1)",
      "file:///c:/x",
      "two words.com",
      "data:text/html,x",
    ])
      expect(cvLink(text), text).toBeUndefined();
  });
});

describe("the PDF of a CV", () => {
  for (const layout of ["modern", "classic"] as const) {
    for (const pageSize of ["A4", "Letter"] as const) {
      it(`prints two pages in reading order (${layout}, ${pageSize})`, async () => {
        for (const language of ["english", "arabic"] as const) {
          const cv = { ...long(language), layout, pageSize };
          const { data, pages } = await build(cv);
          save(`${language}-${layout}-${pageSize}.pdf`, data);
          expect(pages, language).toBe(2);
          expect(
            (await PDFDocument.load(data)).getPage(0).getWidth(),
          ).toBeCloseTo(pageSize === "A4" ? 595.28 : 612, 1);
          const texts = await pagesOf(data, pages);
          expectInOrder(
            texts.join(""),
            language === "english"
              ? reading(cv)
              : reading(cv).flatMap((part) => part.split(" ")),
          );
          // Everything stays inside the margins.
          for (const page of [1, 2]) {
            for (const item of (await readItems(data, page)).filter(({ str }) =>
              str.trim(),
            )) {
              expect(item.x, item.str).toBeGreaterThan(53);
              expect(item.x + item.width, item.str).toBeLessThan(
                (pageSize === "A4" ? 595.28 : 612) - 53,
              );
              expect(item.y, item.str).toBeGreaterThan(54);
            }
          }
        }
      });
    }
  }

  it("keeps one column: texts on one line stand close together", async () => {
    // Some programs read a wide gap as two columns and tear dates at the other side from their job.
    for (const language of ["english", "arabic"] as const) {
      for (const layout of ["modern", "classic"] as const) {
        const { data, pages } = await build({ ...long(language), layout });
        for (let page = 1; page <= pages; page++) {
          const items = (await readItems(data, page)).filter(({ str }) => str.trim());
          items.sort((a, b) => Math.round(b.y) - Math.round(a.y) || a.x - b.x);
          items.slice(1).forEach((item, i) => {
            const before = items[i]!;
            if (Math.round(before.y) !== Math.round(item.y)) return;
            expect(item.x - before.x - before.width, `${before.str} | ${item.str}`).toBeLessThan(14);
          });
        }
      }
    }
  });

  it("never leaves a heading or the title of a job alone at the end of a page", async () => {
    // A summary that grows line by line pushes everything below it over the end of the page, one step at a time.
    for (const layout of ["modern", "classic"] as const) {
      for (let lines = 0; lines < 40; lines += 1) {
        const cv = {
          ...change(long("english", 5), "summary", {
            text: Array.from({ length: lines }, (_, i) => `Line ${i}`).join(
              "\n",
            ),
          }),
          layout,
        };
        const { data, pages } = await buildCvPdf(cv);
        const texts = await pagesOf(data, pages);
        for (const page of texts.slice(0, -1)) {
          expect(page, `${layout} ${lines}`).not.toMatch(
            /(Workexperience|Education|Skills|Languages|Links|Seniorlibrarian\d+|2021–today|Oakmere)$/,
          );
        }
      }
    }
  });

  it("sets an Arabic CV from right to left, with phone numbers and years that can be read", async () => {
    const { data } = await build(sampleCv("arabic"));
    const items = await readItems(data);
    const lineWith = async (text: string) =>
      shownLeftToRight(
        await readGlyphs(data),
        items.find((item) => item.str.includes(text))!.y,
      ).replace(/\s+/g, " ");
    // The mail address stands first, so it is on the right. The phone number keeps its order.
    expect(await lineWith("0100")).toMatch(
      /·\s*\+1 555 0100\s*·\s*layan@example\.com$/,
    );
    // 2017 comes first and is on the right of 2021, at the left end of the line.
    expect(await lineWith("2017")).toMatch(/^2021 – 2017/);
    const right = Math.max(...items.map((item) => item.x + item.width));
    expect(right).toBeCloseTo(595.28 - 54, 0);
  });

  it("leaves out hidden and empty sections, and prints no heading for them", async () => {
    let cv = change(sampleCv("english"), "work", { shown: false });
    cv = change(cv, "education", {
      entries: [{ id: 1, title: " ", place: "", from: "", to: "", text: "\n" }],
    });
    cv = change(cv, "skills", { title: "What I can do" });
    const text = await readBack((await build(cv)).data);
    for (const gone of ["Work experience", "Senior librarian", "Education"])
      expect(text).not.toContain(gone);
    expectInOrder(text.replace(/\s+/g, ""), [
      "Summary",
      "What I can do",
      "Cataloguing",
    ]);
    await expect(build(emptyCv())).rejects.toThrow(
      "Write your name or fill in a section first.",
    );
  });

  it("prints a section where it was moved to", async () => {
    const cv = sampleCv("english");
    cv.sections.reverse();
    for (const layout of ["modern", "classic"] as const)
      expectInOrder(
        (await readBack((await build({ ...cv, layout })).data)).replace(
          /\s+/g,
          "",
        ),
        [
          "Mira Talvane",
          "Links",
          "Languages",
          "Skills",
          "Education",
          "Work experience",
          "Summary",
          "mira@example.com",
        ],
      );
  });

  it("links the mail address and the web address", async () => {
    const doc = await PDFDocument.load((await build(sampleCv("english"))).data);
    const links = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const uris = links
      .asArray()
      .map((_, i) =>
        links
          .lookup(i, PDFDict)
          .lookup(PDFName.of("A"), PDFDict)
          .lookup(PDFName.of("URI"), PDFString)
          .decodeText(),
      );
    expect(uris).toEqual([
      "mailto:mira@example.com",
      "https://example.com/mira",
    ]);
    expect([doc.getTitle(), doc.getAuthor()]).toEqual([
      "Mira Talvane CV",
      "Mira Talvane",
    ]);
  });

  it("survives very long words, titles and dates", async () => {
    const word = "x".repeat(300);
    const cv: Cv = change(
      change(
        change(sampleCv("english"), "work", {
          entries: [
            {
              id: 1,
              title: `${word} end`,
              place: word,
              from: word,
              to: word,
              text: `${word}\n- typed bullet`,
            },
          ],
        }),
        "links",
        {
          title: word,
          pairs: [{ id: 1, name: word, value: `example.com/${word}` }],
        },
      ),
      "contact",
      { address: word },
    );
    for (const layout of ["modern", "classic"] as const) {
      const { data, pages } = await build({ ...cv, name: word, layout });
      for (let page = 1; page <= pages; page++)
        for (const item of (await readItems(data, page)).filter(({ str }) =>
          str.trim(),
        ))
          expect(item.x + item.width).toBeLessThan(595.28 - 53);
      expect((await pagesOf(data, pages)).join("")).toContain("•typedbullet");
    }
  });

  it("names letters that have no font, and ignores invisible marks", async () => {
    await expect(build({ ...emptyCv(), name: "山田" })).rejects.toThrow(
      "Your CV has characters that cannot be printed: 山 田.",
    );
    expect(
      await readBack(
        (await build({ ...emptyCv(), name: "\u200fMira\u0007\tT\u200b" })).data,
      ),
    ).toBe("Mira T");
    expect(
      await readBack((await build({ ...emptyCv(), name: "Žofie Ünal" })).data),
    ).toBe("Žofie Ünal");
  });
});
