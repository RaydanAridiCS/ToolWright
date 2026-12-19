import type { SheetSizeId } from "@toolwright/core/pdf-layout";
import type { ToolFaq } from "../define";

/**
 * The PDF paper-size pages at /convert/<slug>: the Resize PDF tool with the paper already chosen.
 *
 * The tables on these pages are worked out from the tool's own page sizes (apps/web/src/lib/pdf-size-tables.ts). The
 * numbers written in the text below are checked against the same code by apps/web/tests/pdf-size-pages.test.ts.
 */
export interface PdfSizePair {
  slug: string;
  /** The paper the PDF has now, or null when the page takes any size. */
  from: SheetSizeId | null;
  /** The paper the tool opens with. */
  to: SheetSizeId;
  name: string;
  tagline: string;
  primaryKeyword: string;
  seoTitle: string;
  seoDescription: string;
  answer: string;
  howTo: readonly [string, string, string];
  /** What this change does to a page, in words. */
  details: { heading: string; paragraphs: readonly string[] };
  /** When to pick each setting, for this pair of sizes. */
  choose: { fit: string; fill: string; none: string };
  /** Another tool that does a related job better, if there is one. */
  instead?: { slug: string; text: string };
  faq: readonly ToolFaq[];
  relatedPairs: readonly string[];
}

export const PDF_SIZE_PAIRS: readonly PdfSizePair[] = [
  {
    slug: "pdf-to-a4",
    from: null,
    to: "a4",
    name: "PDF to A4 Converter",
    tagline: "Make every page of a PDF A4, whatever size it is now.",
    primaryKeyword: "pdf to a4",
    seoTitle: "PDF to A4 Converter: Resize Any Page Size",
    seoDescription:
      "Turn a PDF of any page size into A4 (210 × 297 mm) in your browser. See the current size, preview the result and keep text sharp. No upload, no sign-up.",
    answer:
      "To change a PDF to A4, open it here: A4 is already chosen. The tool shows the size each page has now, scales the content to fit 210 × 297 mm and saves a new PDF. Text stays selectable, and the file never leaves your device.",
    howTo: [
      "Drop a PDF into the box. The line above the preview shows the size of the page now.",
      "A4 and Fit are already chosen. Check the preview, and look at another page with Preview page if the sizes differ.",
      "Press Resize PDF and download the A4 file.",
    ],
    details: {
      heading: "What happens to each page",
      paragraphs: [
        "Every page is measured on its own, so one PDF can hold Letter pages, A3 plans and phone-sized receipts, and they all come out as A4. Small pages are enlarged and large ones are reduced.",
        "A landscape page becomes landscape A4 and a portrait page becomes portrait A4. To get the same way round everywhere, set Orientation to Portrait or Landscape; a page that was the other way round then sits smaller on its sheet, because it is not turned.",
      ],
    },
    choose: {
      fit: "The safe choice for mixed or unknown sizes: nothing is cut off.",
      fill: "For full-page pictures, when a white strip would look wrong and the edges hold nothing important.",
      none: "When the content must keep its real size, such as a label or a pattern that is smaller than A4.",
    },
    faq: [
      {
        question: "How can I see what page size my PDF has?",
        answer:
          "Open it here. The line above the preview shows the page in millimetres and inches, with the name if it is a standard size, for example 216 × 279 mm, US Letter. Change Preview page to check the other pages.",
      },
      {
        question: "Can I make only some pages A4?",
        answer: "Yes. Set Pages to Selected pages and type the numbers, such as 1-3, 5. The other pages keep the size they have.",
      },
      {
        question: "Does enlarging a small page to A4 make it fuzzy?",
        answer:
          "Text and line drawings stay sharp, because they are scaled and not redrawn as a picture. A photo or a scan has a fixed number of pixels, so it can look coarser when it is printed larger.",
      },
      {
        question: "Will it print at the right size afterwards?",
        answer: "The pages are then exactly 210 × 297 mm. In the print window choose A4 paper and Actual size or 100%, so that the printer does not scale the page a second time.",
      },
    ],
    relatedPairs: ["letter-to-a4-pdf", "a3-to-a4-pdf", "a4-to-a5-pdf", "a4-to-letter-pdf"],
  },
  {
    slug: "a3-to-a4-pdf",
    from: "a3",
    to: "a4",
    name: "A3 to A4 PDF Converter",
    tagline: "Shrink A3 pages to A4 so they print on ordinary paper.",
    primaryKeyword: "a3 to a4 pdf",
    seoTitle: "A3 to A4 PDF Converter: Print on Normal Paper",
    seoDescription:
      "Shrink A3 PDF pages to A4 at 70.7%, with nothing cut off and no new white border. Links and forms keep working. Runs in your browser, with no upload.",
    answer:
      "This A3 to A4 PDF converter scales every page to 70.7%, so a 297 × 420 mm sheet fits 210 × 297 mm exactly. Both sizes have the same shape, so nothing is cut off and no white strip is added. It runs in your browser with no upload.",
    howTo: [
      "Drop the A3 PDF into the box and check that the line above the preview says A3.",
      "Leave A4 and Fit as they are. Add a margin only if your printer cuts off the edges.",
      "Press Resize PDF, download the file and read the smallest text once before you print it all.",
    ],
    details: {
      heading: "Will it still be readable?",
      paragraphs: [
        "A4 is half the area of A3, and each side becomes 70.7% as long. Text set in 12 pt comes out at about 8.5 pt, which most people can read. Text of 8 pt on the A3 sheet comes out at about 5.7 pt, which is hard to read on paper.",
        "The margins shrink by the same amount: 20 mm on A3 becomes about 14 mm on A4. Drawings with a scale change too. A plan drawn at 1:100 is no longer 1:100 after this, so write the new size on it or print it on A3.",
      ],
    },
    choose: {
      fit: "Nearly always the one to use: A3 and A4 have the same shape, so the page fills the sheet with nothing lost.",
      fill: "Gives the same result as Fit here, because there is no strip to fill.",
      none: "Shows only the middle of the A3 page at full size. Use it for a small drawing in the centre of a large sheet.",
    },
    instead: { slug: "crop-pdf", text: "Want the two halves of a landscape A3 sheet as two A4 pages at full size? Trim 210 mm off the right for one page, then open the A3 file again and trim 210 mm off the left for the other." },
    faq: [
      {
        question: "What percentage is A3 to A4?",
        answer: "70.7%, which photocopiers usually show as 71%. Going back from A4 to A3 is 141%. The numbers are the same for A4 and A5, because every A size has the same shape.",
      },
      {
        question: "Can I print an A3 PDF on A4 without changing the file?",
        answer: "Often yes: many print windows have a Fit to page setting that shrinks the page while printing. Changing the file is better when you want to send it, or when a print shop or an upload form asks for A4.",
      },
      {
        question: "Is the text still text after shrinking an A3 page?",
        answer: "Yes. The page is scaled and not turned into a picture, so you can still search, select and copy the text, and zoom in on small print.",
      },
      {
        question: "Does the A4 file become smaller in megabytes?",
        answer: "Hardly. The paper is smaller, but the same text and pictures are stored inside. To make the file itself smaller, use Compress PDF.",
      },
    ],
    relatedPairs: ["pdf-to-a4", "a4-to-a5-pdf", "letter-to-a4-pdf"],
  },
  {
    slug: "a4-to-a5-pdf",
    from: "a4",
    to: "a5",
    name: "A4 to A5 PDF Converter",
    tagline: "Shrink A4 pages to A5 for handouts, planners and small print.",
    primaryKeyword: "a4 to a5 pdf",
    seoTitle: "A4 to A5 PDF Converter: Half-Size Pages",
    seoDescription:
      "Shrink A4 PDF pages to A5 (148 × 210 mm) for handouts, planners and e-readers. Preview the result and keep text sharp. Runs in your browser, no upload.",
    answer:
      "This A4 to A5 PDF converter scales each page to 70.5%, so a 210 × 297 mm page becomes 148 × 210 mm, half the area. Fit keeps everything and leaves less than half a millimetre empty. Your PDF stays on your device.",
    howTo: [
      "Drop the A4 PDF into the box. A5 is already chosen.",
      "Leave Fit on, and check in the preview that the smallest text is still large enough.",
      "Press Resize PDF and download the A5 file.",
    ],
    details: {
      heading: "Text size and holes for a planner",
      paragraphs: [
        "A page written in 12 pt comes out at about 8.5 pt, and 10 pt comes out at about 7 pt. For something people will read for long, set the original in 14 pt or more before you make the PDF: that lands at about 10 pt.",
        "For a ring planner, leave room for the holes. A margin of 10 mm in this tool leaves white space on all four sides and shrinks the content a little more, to about 61% of its A4 size.",
      ],
    },
    choose: {
      fit: "The one to use. The two papers have almost the same shape, so the page fills the sheet.",
      fill: "Takes away the last 0.3 mm strip at the top and bottom. You will not see the difference on paper.",
      none: "Cuts 31 mm off each side and 43.5 mm off the top and bottom. Only useful when the content is a small block in the middle of the page.",
    },
    instead: { slug: "pdf-booklet", text: "Making a folded A5 booklet on A4 paper? Do not shrink the pages first: the booklet maker puts them in folding order, two on each side, and scales them itself." },
    faq: [
      {
        question: "How do I print two A5 pages on one A4 sheet?",
        answer: "You do not need this page for that. Open your A4 file in N-up PDF and choose 2 pages on each sheet: it shrinks them to about A5 size and places them side by side on landscape A4, ready to cut in half.",
      },
      {
        question: "Is A5 exactly half of A4?",
        answer: "Yes, in area. Cut an A4 sheet across the middle and you have two A5 sheets of 148 × 210 mm, with half a millimetre lost to rounding.",
      },
      {
        question: "Why is the scale 70.5% and not 50%?",
        answer: "Half the area is not half the length. Each side shrinks to about 70.5%, and 0.705 times 0.705 is about one half.",
      },
      {
        question: "Can I turn an A5 PDF back into A4?",
        answer: "Yes. Open the A5 file on the PDF to A4 page: Fit enlarges it to about 141%. Text stays sharp, but if you kept the original A4 file, use that one.",
      },
    ],
    relatedPairs: ["pdf-to-a4", "a3-to-a4-pdf", "a4-to-letter-pdf"],
  },
  {
    slug: "letter-to-a4-pdf",
    from: "letter",
    to: "a4",
    name: "Letter to A4 PDF Converter",
    tagline: "Change US Letter pages to A4 with nothing cut off.",
    primaryKeyword: "letter to a4 pdf",
    seoTitle: "Letter to A4 PDF Converter: Nothing Cut Off",
    seoDescription:
      "Change a US Letter PDF (8.5 × 11 in) to A4 in your browser. Keep every edge at 97.3%, or keep the exact text size. Links and forms still work, no upload.",
    answer:
      "This Letter to A4 PDF converter scales 8.5 × 11 inch pages to 97.3%, so nothing is cut off. A4 is narrower and taller than Letter, so about 12.6 mm stays empty at the top and at the bottom. It runs in your browser, with no upload.",
    howTo: [
      "Drop the Letter PDF into the box. The line above the preview should say US Letter.",
      "A4 and Fit are already chosen. Pick Keep size instead if the text must stay exactly as large as it was.",
      "Press Resize PDF and download the A4 file.",
    ],
    details: {
      heading: "Why Letter does not fill an A4 page",
      paragraphs: [
        "Letter is about 6 mm wider than A4 and about 18 mm shorter. The width decides the scale, so the page shrinks to 97.3% and the extra height is left as white space, half above and half below. Text of 12 pt becomes about 11.7 pt, which nobody will notice.",
        "A document with the usual 1 inch margin ends up with about 25 mm at the sides and about 37 mm at the top and bottom. Page numbers and headers move inwards with the rest.",
      ],
    },
    choose: {
      fit: "For forms, slides and anything with content close to the edge. Every part of the page stays.",
      fill: "Enlarges to 106.3% and cuts almost 10 mm off the left and the right. Only for pages with wide side margins.",
      none: "Keeps the text at its real size and cuts 2.9 mm off the left and the right. Good for letters and reports, whose margins are wider than that.",
    },
    faq: [
      {
        question: "Can I print a US Letter PDF on A4 paper without resizing it?",
        answer: "Usually, if you choose Fit in the print window. At Actual size the printer may cut off a few millimetres at the sides, because Letter is wider than A4. Changing the file avoids the question for everyone who prints it.",
      },
      {
        question: "Which countries use Letter and which use A4?",
        answer: "The United States and Canada use Letter for everyday paper, and so do some other countries in the Americas. Most of the world uses A4.",
      },
      {
        question: "Do fillable fields in a US form still work on A4?",
        answer: "Yes. Fields, links and comments are scaled and moved with the page. If the office that gets the form asks for Letter, send it in Letter.",
      },
      {
        question: "Does this work for US Legal pages too?",
        answer: "Yes. Legal is 8.5 × 14 inches, much taller than A4, so Fit shrinks it to 83.5% and leaves about 15 mm empty on each side.",
      },
    ],
    relatedPairs: ["a4-to-letter-pdf", "pdf-to-a4", "a3-to-a4-pdf"],
  },
  {
    slug: "a4-to-letter-pdf",
    from: "a4",
    to: "letter",
    name: "A4 to Letter PDF Converter",
    tagline: "Change A4 pages to US Letter for American printers and forms.",
    primaryKeyword: "a4 to letter pdf",
    seoTitle: "A4 to Letter PDF Converter: 8.5 × 11 Inches",
    seoDescription:
      "Change an A4 PDF to US Letter (8.5 × 11 in) so American printers do not cut off the footer. Preview it first. Runs in your browser, with no upload.",
    answer:
      "This A4 to Letter PDF converter scales each page to 94.1%, so the header and the footer stay on the shorter 8.5 × 11 inch sheet. About 9.2 mm stays empty at the left and at the right. Your PDF never leaves your device.",
    howTo: [
      "Drop the A4 PDF into the box. US Letter is already chosen.",
      "Keep Fit, and look at the top and the bottom of the page in the preview.",
      "Press Resize PDF and download the Letter file.",
    ],
    details: {
      heading: "The footer is the part at risk",
      paragraphs: [
        "Letter is about 18 mm shorter than A4. When an A4 file is printed on Letter paper at full size, the top and the bottom are what goes missing: page numbers, footnotes, a signature line. Scaling to 94.1% brings them back onto the sheet.",
        "Text of 12 pt becomes about 11.3 pt. The white space at the sides grows, because Letter is wider than the scaled page: a 20 mm side margin ends up at about 28 mm.",
      ],
    },
    choose: {
      fit: "For contracts, forms and anything with a header or page numbers. Nothing is lost.",
      fill: "Enlarges to 102.8% and cuts about 13 mm off the top and the bottom. Avoid it when there is a footer.",
      none: "Cuts 8.8 mm off the top and the bottom and keeps the text at its real size. Fine when those margins are empty.",
    },
    faq: [
      {
        question: "What is the A4 size in inches compared with Letter?",
        answer: "A4 is 8.27 × 11.69 inches and Letter is 8.5 × 11 inches. Letter is a little wider and clearly shorter.",
      },
      {
        question: "Should I send my CV in A4 or Letter?",
        answer: "Use the size of the country you send it to: Letter for the United States and Canada, A4 for most others. If you still have the original document, changing its paper size there gives better line and page breaks than scaling the PDF.",
      },
      {
        question: "Will the number of pages change?",
        answer: "No. Each A4 page becomes one Letter page with the same content. The text is not laid out again, so page references and the table of contents stay right.",
      },
      {
        question: "Can I choose US Legal or Tabloid instead?",
        answer: "Yes. Open the New page size list: it also has US Legal, Tabloid, A3, A5 and a custom size in millimetres or inches.",
      },
    ],
    relatedPairs: ["letter-to-a4-pdf", "pdf-to-a4", "a4-to-a5-pdf"],
  },
];

const bySizeSlug = new Map(PDF_SIZE_PAIRS.map((p) => [p.slug, p]));

export function getPdfSizePair(slug: string): PdfSizePair | undefined {
  return bySizeSlug.get(slug);
}
