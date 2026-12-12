import { Stamp } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "watermark-image",
  name: "Watermark & Add Text to Image",
  tagline: "Place text boxes or a single or tiled logo watermark on photos without uploading them.",
  description:
    "Add draggable text boxes or a text or logo watermark to JPG, PNG and WebP images at full resolution in your browser. Choose single corner or repeating tiled placement, adjust opacity, scale and rotation, and batch watermark multiple photos into a ZIP without uploading a single file.",
  primaryKeyword: "watermark image",
  seoTitle: "Watermark Image and Add Text Online, Free",
  seoDescription:
    "Add text boxes or a logo watermark to photos in your browser, tiled or in a corner, single or batch ZIP. Free, with no upload.",
  answer:
    "Watermark & Add Text to Image places draggable text boxes or a single or tiled text or logo watermark onto JPG, PNG and WebP images at full resolution in your browser. Batch watermark multiple photos into a ZIP without uploading them; visible marks discourage reuse but can be cropped out.",
  category: "image",
  keywords: [
    "watermark image",
    "watermark photo",
    "add text to image",
    "add watermark to photo",
    "batch watermark images",
    "tile watermark",
    "add logo to photo",
  ],
  icon: Stamp,
  howTo: [
    "Drop one or more JPG, PNG or WebP images onto the page.",
    "Choose Watermark mode (text or logo, single corner or repeating tiles) or Text boxes mode (drag or use arrow keys to place one or more text labels).",
    "Choose your output format and metadata preference, click Render, and download the image or batch ZIP.",
  ],
  faq: [
    {
      question: "Are my photos or logo uploaded to a server?",
      answer:
        "No. Every image, logo and font is drawn on a local canvas inside your browser tab at full resolution, and batch ZIPs are created in memory. Nothing leaves your device.",
    },
    {
      question: "Does a visible watermark stop someone from copying my image?",
      answer:
        "No. A visible watermark discourages casual reuse and shows credit, especially when tiled across the frame, but anyone can still crop or edit out a visible mark.",
    },
    {
      question: "What happens to EXIF location and camera metadata?",
      answer:
        "Photo metadata is stripped by default for privacy. If you turn on Keep photo metadata, EXIF, IPTC and ICC segments are copied when keeping JPEG as JPEG or PNG as PNG (with EXIF orientation normalized).",
    },
    {
      question: "How does batch watermarking handle photos of different sizes?",
      answer:
        "Size, edge margin and tile spacing are calculated as percentages of each photo's shorter side, so a watermark lands in the same relative place on both portrait and landscape photos of different resolutions.",
    },
    {
      question: "Can the watermarked file be larger than the original?",
      answer:
        "Yes. Drawing text or a logo onto an image re-encodes the pixels, so the output file can be larger than the original depending on format and quality. You can lower JPEG or WebP quality or pass the result to Image Compressor next.",
    },
  ],
  nextStep: { slug: "image-compressor", text: "Need a smaller file after watermarking? Shrink it next with Image Compressor." },
  related: ["image-resizer", "image-crop", "image-compressor", "exif-remover", "pdf-watermark"],
});
