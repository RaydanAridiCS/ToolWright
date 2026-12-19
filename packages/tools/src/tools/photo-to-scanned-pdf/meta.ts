import { FileScan } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "photo-to-scanned-pdf",
  name: "Photo to Scanned PDF",
  tagline: "Straighten photos of paper pages and save them as one clean PDF.",
  description:
    "Photograph a contract, form or receipt and turn it into a PDF that looks scanned. Set the four corners of each page, remove shadows, choose color, gray or black and white, put the pages in order, and save them on A4 or Letter. The photos stay on your device.",
  primaryKeyword: "photo to scanned pdf",
  seoTitle: "Photo to Scanned PDF: Straighten the Page",
  seoDescription:
    "Turn photos of paper into a PDF that looks scanned: set the four corners, straighten the page, remove shadows, and save as A4 or Letter. No upload.",
  answer:
    "Photo to Scanned PDF turns photos of paper into one clean PDF. Set the four corners of each page, and the page is straightened and its light evened out, in color, gray or black and white. It runs in your browser, and the photos are not uploaded. It cannot flatten a curved book page.",
  category: "pdf",
  keywords: ["photo to scanned pdf", "scan document with phone", "straighten photo of document", "document scanner online", "picture of paper to pdf", "remove shadow from document photo", "perspective correction", "deskew photo", "scan receipt to pdf", "black and white scan"],
  icon: FileScan,
  howTo: [
    "Add one photo for each page. Photograph the whole sheet on a surface of another color, so its edges are easy to see.",
    "Check the four corners of each page and drag any that are off. A magnified view shows the exact spot.",
    "Choose the look and the paper size, put the pages in order, and make the PDF.",
  ],
  goodToKnow: [
    { label: "Flat pages only", text: "Four corners describe a flat sheet. A curved page of an open book, or a crumpled paper, stays curved." },
    { label: "Limits", text: "Up to 50 photos in one PDF. Each page is saved with at most 16 million pixels, which is about 400 dpi on A4." },
    { label: "Suggested corners", text: "They are found when the sheet stands out clearly from the table. If not, you place them yourself." },
    { label: "Formats", text: "JPG, PNG and WebP photos. Convert iPhone HEIC photos with HEIC to JPG first if your browser cannot open them." },
  ],
  faq: [
    {
      question: "Are my photos uploaded?",
      answer: "No. The photos are opened, straightened and saved by your own browser, so contracts and identity documents do not leave your device.",
    },
    {
      question: "Can it flatten a page from an open book?",
      answer: "No. It corrects the angle of a flat sheet. Press the book flat or photograph each page straight from above, so the page curves as little as possible.",
    },
    {
      question: "Can I search or copy the text in the PDF?",
      answer: "Not at first: each page is a picture. Choose “Make it searchable” under the finished PDF to add a text layer with Searchable PDF, which reads English and Arabic.",
    },
    {
      question: "Which look should I choose?",
      answer: "Color keeps stamps and blue signatures easy to see. Gray also takes away colored light, and the file is only a little smaller. Black and white is made for printed text and gives the smallest file, but pictures and faint pencil can disappear.",
    },
    {
      question: "Why is there a white margin around my page?",
      answer: "The sheet in the photo does not have the shape of A4 or Letter, such as a receipt, so it keeps its own shape. Turn on “Fill the whole page” to stretch it to the edges.",
    },
    {
      question: "How is this different from Images to PDF?",
      answer: "Images to PDF puts pictures on pages as they are. This tool first straightens the sheet of paper in the photo, cuts away the table around it and evens out the light.",
    },
  ],
  nextStep: { slug: "ocr-pdf", text: "Make the words in your scan searchable and ready to copy." },
  related: ["ocr-pdf", "images-to-pdf", "heic-to-jpg", "compress-pdf", "image-crop", "alternate-mix-pdf", "merge-pdf"],
});
