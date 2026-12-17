import { FileInput } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "images-to-pdf",
  name: "Images to PDF",
  tagline: "Turn JPG, PNG and WebP images into a single PDF.",
  description:
    "Combine photos and scans into one PDF. Reorder pages, choose A4, Letter or fit-to-image page sizes, and set margins. Images are converted in your browser and never uploaded.",
  primaryKeyword: "jpg to pdf",
  seoTitle: "JPG to PDF Converter: Images to One PDF",
  seoDescription:
    "Combine JPG, PNG and WebP images into one PDF. Reorder pages, pick A4, Letter or fit-to-image size. Free, and nothing is uploaded.",
  answer:
    "Images to PDF turns JPG, PNG and WebP images into a single PDF in your browser. Put the pictures in order, choose A4, Letter or fit-to-image pages and set margins. Nothing is uploaded.",
  category: "pdf",
  keywords: ["images to pdf", "jpg to pdf", "png to pdf", "photos to pdf", "convert image to pdf", "scan to pdf"],
  icon: FileInput,
  popular: true,
  goodToKnow: [
    { label: "Formats", text: "JPEG and PNG are embedded as they are, without re-encoding. WebP, GIF and BMP are redrawn and stored as PNG." },
    { label: "Pages", text: "A4 (the default), Letter, Legal, A5 or Fit to each image. Each page holds one image, scaled down to fit and centred, never enlarged." },
    { label: "Margin", text: "Margin runs from 0 to 200 points and starts at 24. In Fit to each image mode each page matches its picture, and margin and landscape are ignored." },
    { label: "Limits", text: "Each file up to 200 MB. WebP, GIF and BMP pictures are also limited to 100 MB, 50 million pixels and 16,384 pixels on a side." },
  ],
  uses: [
    "Combine phone photos of a document into one PDF.",
    "Put a set of scans into a single file for email.",
    "Make a PDF from screenshots for a bug report.",
    "Gather receipts into one PDF.",
  ],
  howTo: ["Drop your images into the box.", "Put them in order and choose the page size and margin.", "Download the PDF."],
  faq: [
    { question: "How do I convert JPG to PDF?", answer: "Drop your JPG files, put them in order, choose a page size and download the PDF." },
    { question: "Can I combine several images into one PDF?", answer: "Yes. Each image becomes a page, and you can reorder them before you save." },
    { question: "Are my images uploaded?", answer: "No. The PDF is built in your browser." },
    { question: "Which page sizes and image formats work?", answer: "JPG, PNG, WebP, GIF and BMP images work (JPG and PNG are embedded directly; others are converted to PNG first). Choose A4, US Letter, US Legal or A5 in portrait or landscape, or Fit to each image (which matches each image's own size and orientation)." },
  ],
  nextStep: { slug: "compress-pdf", text: "PDF too large? Compress it next." },
  related: ["photo-to-scanned-pdf", "merge-pdf", "image-converter", "image-compressor", "compress-pdf", "combine-images"],
});
