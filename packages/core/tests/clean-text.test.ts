import { describe, expect, it } from "vitest";
import { cleanTextForAi } from "../src/clean-text";

// Text as it comes out of a PDF: lines broken at the page width, a hyphenated word, a running header and page numbers.
const PDF_COPY = [
  "ACME Annual Report 2025",
  "The company grew in every region during the year, helped by strong",
  "demand for its new products and a careful approach to costs and infor-",
  "mation systems across the group.",
  "Outlook",
  "Management expects growth to continue next year, although the pace",
  "may slow in the second half.",
  "- 1 -",
  "ACME Annual Report 2025",
  "Risks include currency movements, supply chain delays and changes",
  "in regulation that affect the sectors the company works in today.",
  "Page 2 of 3",
  "ACME Annual Report 2025",
  "• First point",
  "• Second point",
  "3",
].join("\n");

describe("cleanTextForAi", () => {
  it("rejoins broken lines and hyphenated words, and removes running headers and page numbers", () => {
    const result = cleanTextForAi(PDF_COPY);
    expect(result.text).toBe([
      "The company grew in every region during the year, helped by strong demand for its new products and a careful approach to costs and information systems across the group.",
      "Outlook",
      "Management expects growth to continue next year, although the pace may slow in the second half.",
      "Risks include currency movements, supply chain delays and changes in regulation that affect the sectors the company works in today.",
      "• First point",
      "• Second point",
    ].join("\n"));
    expect(result.stats).toMatchObject({ pageNumbers: 3, repeated: 3, hyphenated: 1 });
    expect(result.repeatedLines).toEqual(["ACME Annual Report 2025"]);
  });

  it("joins a short paste too, but keeps a break where a sentence ends before a capital", () => {
    expect(cleanTextForAi("The company grew in every region during the year, helped by\nstrong demand for its products.").text).toBe("The company grew in every region during the year, helped by strong demand for its products.");
    expect(cleanTextForAi("The first paragraph ends at the very end of this long line.\nThe second paragraph starts here, on a line of its own.").text).toBe("The first paragraph ends at the very end of this long line.\nThe second paragraph starts here, on a line of its own.");
  });

  it("treats repeated lines whose numbers differ as one header", () => {
    const text = ["Draft v1 — page 1", "Body one.", "Draft v1 — page 2", "Body two.", "Draft v1 — page 3", "Body three."].join("\n");
    const result = cleanTextForAi(text, { joinLines: false });
    expect(result.text).toBe("Body one.\nBody two.\nBody three.");
    expect(result.repeatedLines).toEqual(["Draft v1 — page 1"]);
  });

  it("keeps lines that repeat fewer than three times, and short repeated words", () => {
    const text = "Yes\nNo\nYes\nNo\nYes\nIntro\nIntro";
    expect(cleanTextForAi(text, { joinLines: false }).text).toBe(text);
  });

  it("removes invisible characters and odd spaces, and collapses spacing", () => {
    const result = cleanTextForAi("\uFEFFHello\u200B  world\u00A0again\u00AD.\n\n\n\nNext\t\tline   ");
    expect(result.text).toBe("Hello world again.\n\nNext line");
    expect(result.stats.invisible).toBe(4);
  });

  it("joins one paragraph of 50,000 lines without slowing down", () => {
    const line = "The river runs past the old garden and the stone bridge near the mar-\nket and then goes on below the hill towards the sea, where it is";
    const text = Array(25_000).fill(line).join("\n");
    const { text: cleaned } = cleanTextForAi(text, { removeRepeated: false });
    expect(cleaned.split("\n")).toHaveLength(1);
    expect(cleaned.match(/near the market/g)).toHaveLength(25_000);
  });

  it("straightens punctuation only when asked", () => {
    const text = "“Quoted” – it’s… done";
    expect(cleanTextForAi(text).text).toBe(text);
    expect(cleanTextForAi(text, { plainPunctuation: true }).text).toBe('"Quoted" - it\'s... done');
  });

  it("changes nothing that is turned off", () => {
    const off = { joinLines: false, joinHyphenated: false, removeRepeated: false, removePageNumbers: false, removeInvisible: false, collapseSpace: false };
    expect(cleanTextForAi(PDF_COPY, off).text).toBe(PDF_COPY);
  });
});
