import { FileImage } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "image-converter",
  name: "Image Converter",
  tagline: "Convert between JPG, PNG, WebP and AVIF in your browser.",
  description:
    "Change image formats instantly: PNG to JPG, JPG to WebP, WebP to PNG and more. Handles transparency, supports batches and ZIP download, and never uploads your files.",
  primaryKeyword: "image converter",
  seoTitle: "Image Converter: PNG, JPG, WebP and AVIF",
  seoDescription:
    "Convert images between JPG, PNG, WebP and AVIF in your browser. Batch conversion with ZIP download. Free, no upload, no sign-up.",
  answer:
    "Image Converter changes image formats in your browser: PNG to JPG, JPG to WebP, WebP to PNG and more. It handles transparency, converts batches with a ZIP download, and never uploads your files.",
  category: "image",
  keywords: ["image converter", "png to jpg", "jpg to png", "webp to png", "convert to webp", "avif converter", "heic alternative"],
  icon: FileImage,
  popular: true,
  goodToKnow: [
    { label: "Formats", text: "Saves JPEG, PNG, WebP or AVIF (AVIF only where the browser can encode it). If the chosen format cannot be encoded, a PNG is saved and a warning shows. Animated GIF output is not possible." },
    { label: "Limits", text: "Each file up to 200 MB, 100 million pixels and 16,384 pixels on a side. Several results can be downloaded together as a ZIP." },
    { label: "Quality", text: "Quality runs from 10 to 100 and starts at 90 with WebP as the default output. PNG is lossless and ignores the slider." },
    { label: "Transparency", text: "JPEG output fills transparent areas with a background colour, white by default. A switch applies the colour to other formats too." },
  ],
  uses: [
    "Convert PNG screenshots to WebP or JPEG for smaller web pages.",
    "Turn a WebP image into JPG or PNG for an app that does not accept WebP.",
    "Convert a BMP to PNG or JPEG.",
    "Convert a folder of images at once and download a ZIP.",
  ],
  howTo: ["Drop one or more images.", "Choose the output format and quality.", "Download each image, or all of them as a ZIP."],
  faq: [
    { question: "How do I convert PNG to JPG?", answer: "Drop the PNG, choose JPG as the output format and download the result. Transparent areas are filled with a background color, because JPG has no transparency." },
    { question: "Is AVIF supported?", answer: "AVIF output depends on your browser, so the option is marked (if supported)." },
    { question: "Are my images uploaded?", answer: "No. They are converted in your browser and never leave your device." },
    { question: "Which input formats can it read?", answer: "Any image format your browser can decode, including JPG, PNG, WebP, GIF, BMP and AVIF, and outputs JPEG, PNG, WebP or AVIF where supported. Animated images are exported as a single frame." },
  ],
  nextStep: { slug: "image-compressor", text: "Converted and still too large? Compress the image further." },
  related: ["heic-to-jpg", "image-compressor", "image-resizer", "svg-to-png", "image-to-svg", "image-compare", "gif-maker", "image-crop"],
});
