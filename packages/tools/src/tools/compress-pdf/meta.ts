import { Shrink } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "compress-pdf",
  name: "Compress PDF",
  tagline: "Make a PDF smaller by recompressing its images. Nothing is uploaded.",
  description:
    "Shrink a PDF in your browser by strength or to a target file size such as 200 KB or 1 MB. Keep text recompresses photos while leaving text, links and forms alone; Smallest file turns each page into a picture. Nothing leaves your device, and you never get a file bigger than the original.",
  primaryKeyword: "compress pdf",
  seoTitle: "Compress PDF Online Free, No Upload",
  seoDescription:
    "A PDF compressor that runs in your browser: compress by strength or to a target size. No upload, no sign-up, and never a file bigger than the original.",
  answer:
    "Compress PDF reduces a PDF's size in your browser with no upload. Choose Light, Balanced, Strong or Target size (such as 200 KB or 1 MB). Keep text recompresses photos while keeping selectable text; Smallest file turns pages into pictures. If a target cannot be met, it says so and never returns a larger file.",
  otherMeaning: { slug: "resize-pdf", text: "This page makes the file smaller, not the paper. Need another page size, such as A4?" },
  category: "pdf",
  keywords: ["compress pdf", "reduce pdf size", "shrink pdf", "pdf compressor", "make pdf smaller", "compress pdf no upload", "pdf too large", "compress pdf to target size", "compress pdf to 1mb", "compress pdf to 200kb"],
  icon: Shrink,
  popular: true,
  goodToKnow: [
    { label: "Limits", text: "One PDF of up to 300 MB, with a warning from 50 MB up. A PDF of 200 pages or more also gets a warning in either mode, and Smallest file mode takes at most 1,000 pages." },
    { label: "Quality", text: "Quality runs from 30 to 95 and resolution from 50 to 600 dpi. The presets are Light (85, 300 dpi), Balanced (72, 150 dpi, the default) and Strong (55, 100 dpi)." },
    { label: "Keep text mode", text: "Recompresses only JPEG-encoded images and replaces one only if the new one is at least 10% smaller. Masks, CMYK and other image types are left as they are, and text, links and bookmarks are untouched." },
    { label: "Smallest file mode", text: "Draws every page as a JPEG picture. Selectable text, links, fillable fields and bookmarks are lost, and the result is offered only if it is at least 10% smaller." },
    { label: "Target size", text: "A target size from 1 KB to 300 MB can be set. The search makes at most 16 attempts, then offers the original if nothing smaller was found." },
  ],
  uses: [
    "Shrink a PDF to fit an email attachment limit.",
    "Meet the size cap on an upload form by setting a target size.",
    "Make a large scan smaller with the Smallest file mode.",
    "Reduce a PDF full of photos while keeping its text selectable.",
  ],
  howTo: [
    "Drop a PDF. The tool lists how much of it is images.",
    "Choose Keep text (recompress photos only) or Smallest file (every page becomes a picture, so text can no longer be selected).",
    "Pick By strength (Light, Balanced or Strong) or Target size (200 KB, 500 KB, 1 MB, 2 MB or your own limit), then compress and download.",
  ],
  faq: [
    {
      question: "Can I compress a PDF to a target size like 200 KB or 1 MB?",
      answer: "Yes. Switch Goal to Target size, choose a preset (200 KB, 500 KB, 1 MB or 2 MB) or enter your own KB or MB limit, and the tool searches image quality and resolution to land at or under your limit. It never promises an exact byte size; if text, fonts or structure alone exceed the target, it tells you plainly, gives the smallest result found and suggests Split PDF.",
    },
    {
      question: "How do I compress a PDF for email?",
      answer: "Switch Goal to Target size and enter about 70% of the limit your mail service gives, for example 7 MB for a limit of 10 MB. Mail turns attachments into text on the way, which makes them about a third bigger than the file on your disk. If the PDF cannot get that small, split it and send two messages.",
    },
    {
      question: "Is this PDF compressor really free?",
      answer: "Yes. There is no account, no daily limit and no watermark. The work is done by your own device, so a file costs us nothing to process.",
    },
    {
      question: "Is my PDF uploaded to a server?",
      answer: "No. The work happens in a background thread of this tab. Check the Network tab of your browser's developer tools: no request carries your file. Use it once, disconnect from the internet and it still works.",
    },
    {
      question: "What is the difference between Keep text and Smallest file?",
      answer:
        "Keep text only recompresses the JPEG photos inside the PDF. Text stays selectable and searchable, and links, forms and bookmarks keep working. Smallest file draws every page and saves it as a picture. That usually saves the most, but you lose selectable text, copy and paste, links, fillable fields, bookmarks and screen-reader structure.",
    },
    {
      question: "Why did Keep text save nothing?",
      answer:
        "It can only recompress JPEG images. A PDF with no images, or with images stored without loss (common for screenshots and exports from office software), black-and-white scans, JPEG 2000 or CMYK photos has nothing it can shrink. The tool lists what it skipped. Smallest file can still shrink those, at the cost of the text.",
    },
    {
      question: "Can it make my file bigger?",
      answer: "No. If the result is not smaller than your original (or, for Smallest file, at least 10% smaller), the tool says so and offers your original instead.",
    },
    {
      question: "What about password-protected and signed PDFs?",
      answer: "Password-protected files ask for their password and are opened in this tab; the compressed copy is saved without a password. A digitally signed PDF can be compressed, but any change makes the signature invalid, and the tool warns you before you start.",
    },
    {
      question: "Will the colors change?",
      answer: "Photos are recompressed as ordinary RGB or gray JPEGs, so colors can shift slightly for images that used a wide-gamut color profile. Smallest file also falls back to simpler color handling for those profiles.",
    },
    {
      question: "Is there a size limit?",
      answer: "Files up to 300 MB, and up to 1,000 pages for Smallest file. Bigger files can exhaust a browser tab's memory, so the tool refuses them and suggests splitting the file first. Large files can take a minute or more; you can cancel at any time.",
    },
  ],
  nextStep: { slug: "merge-pdf", text: "Compressing several files? Merge the PDFs into one first." },
  related: ["merge-pdf", "split-pdf", "images-to-pdf", "image-compressor", "pdf-to-images", "pdf-to-text"],
});
