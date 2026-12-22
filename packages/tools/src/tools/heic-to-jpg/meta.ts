import { Image } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "heic-to-jpg",
  name: "HEIC to JPG",
  tagline: "Convert iPhone HEIC and HEIF photos to JPG or PNG in your browser.",
  description:
    "Convert Apple HEIC and HEIF images to standard JPG or PNG without uploading personal photos. Strips EXIF and GPS metadata by default, converts batches with ZIP download, and tries your browser's own decoder before loading the local WebAssembly fallback.",
  primaryKeyword: "heic to jpg",
  seoTitle: "HEIC to JPG Converter: Convert iPhone Photos",
  seoDescription:
    "Convert HEIC and HEIF photos from iPhone to JPG or PNG in your browser. Batch convert with ZIP download, strip EXIF by default, no uploads.",
  answer:
    "HEIC to JPG converts Apple HEIC and HEIF photos to standard JPG or PNG files directly in your browser. It strips EXIF and GPS metadata by default (with an option to keep EXIF), handles batches with a ZIP download, and never uploads your photos.",
  category: "image",
  keywords: [
    "heic to jpg",
    "heic to jpeg",
    "heic to png",
    "convert heic",
    "heif to jpg",
    "iphone photo converter",
    "offline heic converter",
  ],
  icon: Image,
  popular: true,
  goodToKnow: [
    { label: "Input", text: "Accepts .heic, .heif and .hif files, up to 100 MB each, 100 files per batch, 16,384 pixels on a side and 50 million pixels." },
    { label: "Decoding", text: "Tries your browser's own HEIC decoder first and falls back to a built-in one only if that fails. The fallback gives up after 60 seconds without progress." },
    { label: "Quality", text: "JPG quality runs from 10 to 100 (default 90). PNG is lossless. JPG is painted on white, so transparency is flattened." },
    { label: "Metadata", text: "Metadata is removed by default. Keep EXIF copies it across with the orientation set upright, and leaves it out with a note if a JPG's EXIF block is over 65,527 bytes." },
    { label: "Batches", text: "Files convert one after another. Download them one by one or as a ZIP." },
  ],
  uses: [
    "Convert iPhone photos to JPG for a site that rejects HEIC.",
    "Send photos to people whose computer cannot open HEIC.",
    "Convert a whole batch and download it as one ZIP.",
    "Convert to PNG when you need a lossless copy.",
  ],
  howTo: [
    "Drop one or more .heic or .heif photos onto the dropzone (up to 100 files per batch).",
    "Choose JPG or PNG, adjust JPG quality if needed, and keep metadata stripped or turn on Keep EXIF metadata.",
    "Download each converted image, save all of them together as a ZIP, or send them straight to another image tool.",
  ],
  faq: [
    {
      question: "Are my HEIC photos uploaded to a server?",
      answer:
        "No. Conversion runs locally in your browser. On browsers that support HEIC natively (such as Safari on macOS and iOS) your browser decodes the photo directly; on Chrome, Firefox and Edge, a separate local worker under /heic/ loads libheif WebAssembly from this site only when needed. No photo bytes ever leave your device.",
    },
    {
      question: "Does converting HEIC to JPG remove GPS location and EXIF metadata?",
      answer:
        "Yes, by default. Stripping metadata removes GPS coordinates, camera model, date and other EXIF tags. If you want to keep camera details, turn on Keep EXIF metadata before downloading; EXIF Orientation is automatically reset to 1 because the output pixels are already rotated upright.",
    },
    {
      question: "What happens to Live Photos and HDR photos?",
      answer:
        "Live Photos are exported as a single still image; the paired .mov video clip is not included. HDR or 10-bit HEIC images are decoded to standard 8-bit sRGB pixels when written to JPG or PNG.",
    },
    {
      question: "How many HEIC files can I convert at once?",
      answer:
        "Up to 100 files per batch, up to 100 MB and 50 megapixels per photo. Very large photos or large batches depend on your device's available memory; you can cancel a running batch at any time.",
    },
    {
      question: "Should I pick JPG or PNG?",
      answer:
        "Pick JPG (around 85% to 90% quality) for everyday photos and smaller files. Pick PNG if you need lossless output or transparency, keeping in mind PNG files are much larger for camera photos.",
    },
  ],
  nextStep: {
    slug: "image-compressor",
    text: "Want smaller JPG files for email or web? Compress the converted images next.",
  },
  related: ["image-converter", "image-compressor", "exif-remover", "image-resizer", "watermark-image"],
});
