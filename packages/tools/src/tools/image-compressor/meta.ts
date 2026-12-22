import { ImageDown } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "image-compressor",
  name: "Image Compressor",
  tagline: "Shrink JPG, PNG and WebP images without uploading them anywhere.",
  description:
    "Compress photos and graphics right in your browser. Adjust the quality, optionally resize, and compare file sizes before and after. Batch many images at once and download them together as a ZIP. Your images never leave your device.",
  primaryKeyword: "image compressor",
  seoTitle: "Image Compressor: Compress JPG, PNG, WebP",
  seoDescription:
    "Compress JPG, PNG and WebP images in your browser. Set the quality, compare sizes, batch many files. No upload, no sign-up, no watermark.",
  answer:
    "Image Compressor reduces the file size of JPG, PNG and WebP images in your browser. Choose a quality, optionally resize, compare the sizes before and after, and download many images at once as a ZIP. Nothing is uploaded.",
  category: "image",
  keywords: ["image compressor", "compress jpg", "compress png", "reduce image size", "optimize images", "tinypng alternative", "shrink photo"],
  icon: ImageDown,
  popular: true,
  goodToKnow: [
    { label: "Formats", text: "Opens images your browser can decode and saves JPEG, PNG, WebP or AVIF (AVIF only where the browser can encode it). Keep original keeps those four; any other input, such as GIF or BMP, becomes PNG." },
    { label: "Limits", text: "Each file up to 200 MB, 100 million pixels and 16,384 pixels on a side. Several results can be downloaded together as a ZIP." },
    { label: "Quality", text: "Quality runs from 10 to 100 and starts at 75 for compression. The slider is disabled only when PNG is the chosen output format. With Keep original format, a PNG input is still saved as PNG and the slider does not change it." },
    { label: "Size", text: "Compressing never falls back to the original, so a file can come out larger. The result shows a red +N% when it does." },
    { label: "Transparency", text: "JPEG has no transparency, so transparent areas are filled with a background colour, white by default." },
  ],
  uses: [
    "Make photos smaller before putting them on a website.",
    "Shrink a batch of pictures and download them as one ZIP.",
    "Fit an image under an upload size limit.",
    "Compare formats by saving the same picture as WebP and JPEG.",
  ],
  howTo: ["Drop one or more images.", "Pick a quality (75% is a good start) or choose WebP for the smallest files.", "Check the before and after sizes, then download."],
  faq: [
    { question: "Is my image uploaded to a server?", answer: "No. Compression uses your browser's canvas, so the image stays on your device. You can verify this with your browser's network tab." },
    { question: "Will compression remove EXIF metadata?", answer: "Yes. Re-encoding through the canvas drops EXIF and other metadata, including GPS location. Use the EXIF Remover if you want to strip metadata without recompressing." },
    { question: "Why did my PNG not get smaller?", answer: "PNG is lossless, so the quality slider does not apply to PNG output. To make a PNG significantly smaller, switch Output format to WebP or JPEG, or resize the image." },
    { question: "Can I compress images to a specific size like 100 KB?", answer: "This tool lets you set a quality percentage and optional dimensions. To aim under an exact kilobyte cap, use Compress to Target Size." },
  ],
  nextStep: { slug: "image-resizer", text: "Still too big? Resize the image to smaller dimensions as well." },
  related: ["heic-to-jpg", "image-converter", "image-resizer", "image-target-size", "image-compare", "exif-remover", "gif-editor", "svg-optimizer", "image-crop"],
});
