import type { ToolFaq } from "../define";
import type { OutputFormat } from "../shared/image";

export interface ImagePair {
  slug: string;
  from: { label: string; accept: string };
  to: { label: string; mime: OutputFormat };
  name: string;
  tagline: string;
  primaryKeyword: string;
  seoTitle: string;
  seoDescription: string;
  answer: string;
  howTo: readonly [string, string, string];
  faq: readonly ToolFaq[];
  relatedPairs: readonly string[];
}

export const IMAGE_PAIRS: readonly ImagePair[] = [
  {
    slug: "jpg-to-png",
    from: { label: "JPG", accept: "image/jpeg,.jpg,.jpeg" },
    to: { label: "PNG", mime: "image/png" },
    name: "JPG to PNG Converter",
    tagline: "Convert JPEG photos to lossless PNG files in your browser.",
    primaryKeyword: "jpg to png",
    seoTitle: "JPG to PNG Converter: Lossless, No Upload",
    seoDescription:
      "Convert JPG images to lossless PNG in your browser. Batch convert with ZIP download, no upload, no sign-up and no watermark.",
    answer:
      "JPG to PNG Converter turns JPEG images into lossless PNG files in your browser. Use it when an editor, form or print workflow requires PNG or when you want to avoid further JPEG re-compression during repeated edits. Files stay on your device.",
    howTo: [
      "Drop one or more JPG files onto the converter, or click to pick them.",
      "PNG is already selected as the output format; resize the image if you need smaller dimensions.",
      "Download each PNG on its own, or download all converted files as a ZIP.",
    ],
    faq: [
      {
        question: "Does converting JPG to PNG improve image quality?",
        answer:
          "No. JPEG compression already discarded detail when the original file was saved, and converting to PNG cannot restore it. Saving as PNG only prevents new lossy compression artefacts if you edit and re-save the image later.",
      },
      {
        question: "Why is the converted PNG file larger than the original JPG?",
        answer:
          "JPEG uses lossy compression tuned for photographs, while PNG stores every pixel losslessly. A photographic JPG typically grows several times larger when saved as PNG, which is normal for lossless storage.",
      },
      {
        question: "Does converting a JPG to PNG make the background transparent?",
        answer:
          "No. JPG does not store a transparency channel, so the converted PNG keeps the original solid background. PNG simply gives you a lossless file that supports transparency if you later edit it in an image editor.",
      },
      {
        question: "Are my JPG files uploaded to a server?",
        answer:
          "No. Decoding and PNG encoding run on your device through your browser's canvas API. Nothing leaves your computer.",
      },
    ],
    relatedPairs: ["png-to-jpg", "jpg-to-webp", "webp-to-png"],
  },
  {
    slug: "png-to-jpg",
    from: { label: "PNG", accept: "image/png,.png" },
    to: { label: "JPG", mime: "image/jpeg" },
    name: "PNG to JPG Converter",
    tagline: "Convert PNG images to smaller JPG files with background fill.",
    primaryKeyword: "png to jpg",
    seoTitle: "PNG to JPG Converter: Shrink PNGs Locally",
    seoDescription:
      "Convert PNG images to smaller JPG files in your browser. Pick quality and background fill colour for transparency. Free, no upload.",
    answer:
      "PNG to JPG Converter turns large PNG files into compact JPEG images in your browser. Because JPEG does not support transparency, transparent pixels are filled with white by default or any background colour you pick. Nothing is uploaded.",
    howTo: [
      "Drop one or more PNG files onto the converter, or click to browse.",
      "JPEG is already selected; adjust the quality slider and pick a background colour if your PNG has transparent areas.",
      "Download each JPG file, or grab the whole batch in one ZIP.",
    ],
    faq: [
      {
        question: "What happens to transparent areas when converting PNG to JPG?",
        answer:
          "JPEG has no alpha channel, so transparent pixels cannot be preserved. By default they are filled with white, and you can choose any other solid fill colour in the converter before downloading.",
      },
      {
        question: "Will converting PNG to JPG reduce file size?",
        answer:
          "Usually yes, especially for screenshots with photos or rich colour. At 85 to 90 percent quality, JPEG files are often a fraction of the PNG size. Very simple flat graphics with few colours can occasionally stay similar in size.",
      },
      {
        question: "Does PNG to JPG lose image quality?",
        answer:
          "Yes, JPEG is a lossy format. At the default 90 percent quality setting, photographs look nearly identical while shrinking considerably, though sharp text and thin lines in UI screenshots can show faint compression halos at lower quality.",
      },
      {
        question: "Can I batch convert multiple PNG files to JPG at once?",
        answer:
          "Yes. Drop as many PNG files as you need; they convert in your browser with the same quality and background settings, and you can download them all together as a ZIP.",
      },
    ],
    relatedPairs: ["jpg-to-png", "png-to-webp", "webp-to-jpg"],
  },
  {
    slug: "webp-to-jpg",
    from: { label: "WebP", accept: "image/webp,.webp" },
    to: { label: "JPG", mime: "image/jpeg" },
    name: "WebP to JPG Converter",
    tagline: "Convert WebP images to widely supported JPG files on your device.",
    primaryKeyword: "webp to jpg",
    seoTitle: "WebP to JPG Converter: Free, In Browser",
    seoDescription:
      "Convert WebP images to JPG in your browser for older apps, email and print. Control quality and transparency fill, with no upload.",
    answer:
      "WebP to JPG Converter turns modern WebP files into standard JPEG images that open in older photo editors, office suites and upload forms. Transparency is filled with white or a colour you choose, and everything runs locally in your browser.",
    howTo: [
      "Drop your WebP files onto the converter, or click to select them.",
      "JPEG is preselected; set the quality level and choose a background colour if the WebP has transparency.",
      "Download each JPG, or download all converted images as a ZIP.",
    ],
    faq: [
      {
        question: "What happens if I convert an animated WebP to JPG?",
        answer:
          "JPEG only supports still images, and browser canvas decoding reads the first frame. Converting an animated WebP produces a still JPG of its opening frame.",
      },
      {
        question: "Why is the JPG larger than the WebP file?",
        answer:
          "WebP compresses images more efficiently than JPEG at the same visual quality. Re-encoding a WebP as a high-quality JPG often increases file size; lowering the quality slider reduces it again.",
      },
      {
        question: "How are transparent WebP images handled?",
        answer:
          "WebP supports transparency, whereas JPEG does not. Transparent pixels are flattened onto a white background by default, or onto any colour you select with the background colour picker.",
      },
      {
        question: "Why do some apps still ask for JPG instead of WebP?",
        answer:
          "Older desktop software, print labs and some upload forms only accept JPEG or PNG. Converting locally gives you a compatible JPG without sending your image to a remote server.",
      },
    ],
    relatedPairs: ["webp-to-png", "jpg-to-webp", "png-to-jpg"],
  },
  {
    slug: "webp-to-png",
    from: { label: "WebP", accept: "image/webp,.webp" },
    to: { label: "PNG", mime: "image/png" },
    name: "WebP to PNG Converter",
    tagline: "Convert WebP images to lossless PNG while keeping transparency.",
    primaryKeyword: "webp to png",
    seoTitle: "WebP to PNG Converter: Keep Transparency",
    seoDescription:
      "Convert WebP images to lossless PNG in your browser with transparency preserved. Batch convert with ZIP download, no upload.",
    answer:
      "WebP to PNG Converter turns WebP files into lossless PNG images in your browser while preserving alpha transparency. Use it when a design tool, slide deck or upload form rejects WebP. Every file stays on your device.",
    howTo: [
      "Drop one or more WebP images onto the converter, or click to choose them.",
      "PNG is already selected and keeps transparent pixels intact unless you turn on background fill.",
      "Download each PNG file individually, or download the batch as a ZIP.",
    ],
    faq: [
      {
        question: "Does WebP to PNG preserve transparency?",
        answer:
          "Yes. Both WebP and PNG support full alpha transparency, so transparent pixels carry straight over to the PNG unless you turn on Fill transparency with color.",
      },
      {
        question: "What happens to animated WebP files?",
        answer:
          "Standard PNG is a still-image format, so converting an animated WebP exports only the first frame as a static PNG.",
      },
      {
        question: "Why did my file size grow after converting WebP to PNG?",
        answer:
          "PNG uses lossless compression, while most WebP images on the web use lossy compression or tighter lossless packing. A larger PNG file is expected and means no further compression loss was added.",
      },
      {
        question: "Does converting WebP to PNG lose any more detail?",
        answer:
          "No. PNG stores the decoded pixels losslessly, so the converted file matches what your browser decoded from the WebP without adding a second round of lossy artefacts.",
      },
    ],
    relatedPairs: ["webp-to-jpg", "png-to-webp", "jpg-to-png"],
  },
  {
    slug: "jpg-to-webp",
    from: { label: "JPG", accept: "image/jpeg,.jpg,.jpeg" },
    to: { label: "WebP", mime: "image/webp" },
    name: "JPG to WebP Converter",
    tagline: "Convert JPG photos to smaller WebP images for faster web pages.",
    primaryKeyword: "jpg to webp",
    seoTitle: "JPG to WebP Converter: Smaller Web Images",
    seoDescription:
      "Convert JPG photos to WebP in your browser to shrink image weight for the web. Adjust quality, resize and batch convert with no upload.",
    answer:
      "JPG to WebP Converter encodes JPEG photos into WebP in your browser for lighter web pages. You can tune quality, resize oversized photos in the same pass and compare the before-and-after file size immediately. Nothing is uploaded.",
    howTo: [
      "Drop your JPG photos onto the converter, or click to select them.",
      "WebP is already selected; adjust quality or set a maximum width for web delivery.",
      "Check the size reduction on each image and download individually or as a ZIP.",
    ],
    faq: [
      {
        question: "How much smaller is WebP than JPG?",
        answer:
          "Results depend on the photo and the quality setting, so the converter shows the exact before-and-after byte count for each file. At similar visual quality, WebP is commonly smaller than JPEG, though an already heavily compressed JPG can occasionally grow at high quality settings.",
      },
      {
        question: "Which browsers support WebP images?",
        answer:
          "All current versions of Chrome, Firefox, Safari and Edge display WebP images natively. Only very old browsers and some legacy desktop apps still need a JPG fallback.",
      },
      {
        question: "Does converting JPG to WebP cause generation loss?",
        answer:
          "Yes, because both formats use lossy compression here. Keep quality around 80 to 90 percent for photographs, or start from an uncompressed original if you have one.",
      },
      {
        question: "What if the WebP file turns out larger than my original JPG?",
        answer:
          "That happens when the source JPG was already compressed at a low quality and the WebP quality slider is set higher, such as 90 percent. Lower the quality slider until the WebP beats the original size, or keep the original JPG.",
      },
    ],
    relatedPairs: ["png-to-webp", "webp-to-jpg", "jpg-to-png"],
  },
  {
    slug: "png-to-webp",
    from: { label: "PNG", accept: "image/png,.png" },
    to: { label: "WebP", mime: "image/webp" },
    name: "PNG to WebP Converter",
    tagline: "Convert PNG graphics to smaller WebP files and keep transparency.",
    primaryKeyword: "png to webp",
    seoTitle: "PNG to WebP Converter: Smaller, With Alpha",
    seoDescription:
      "Convert PNG images to WebP in your browser while keeping transparency. Shrink screenshots and web graphics with no upload or sign-up.",
    answer:
      "PNG to WebP Converter shrinks PNG graphics, screenshots and transparent icons into WebP files right in your browser. Alpha transparency is kept intact unless you choose a fill colour, and your images never leave your device.",
    howTo: [
      "Drop one or more PNG images onto the converter, or click to browse.",
      "WebP is already selected; adjust the quality slider while keeping transparency intact.",
      "Download the converted WebP files individually, or download all of them as a ZIP.",
    ],
    faq: [
      {
        question: "Does PNG to WebP keep transparent backgrounds?",
        answer:
          "Yes. Unlike JPEG, WebP supports full alpha transparency, so transparent logos, icons and cutouts keep their transparent pixels unless you turn on Fill transparency with color.",
      },
      {
        question: "Is browser WebP encoding lossless or lossy?",
        answer:
          "Browsers encode WebP via canvas as lossy WebP controlled by the quality slider. At 90 percent quality most UI screenshots and graphics shrink considerably with minimal visible change, while pixel-exact lossless output requires staying in PNG.",
      },
      {
        question: "Why convert PNG to WebP instead of JPG?",
        answer:
          "WebP shrinks files substantially like JPG, but still keeps transparency and generally handles sharp edges in screenshots better than JPEG at comparable sizes.",
      },
      {
        question: "Can I resize and convert PNG to WebP in one step?",
        answer:
          "Yes. Use the Resize option inside the converter to cap the width or scale by percentage before encoding to WebP.",
      },
    ],
    relatedPairs: ["jpg-to-webp", "webp-to-png", "png-to-jpg"],
  },
];

const byPairSlug = new Map(IMAGE_PAIRS.map((p) => [p.slug, p]));

export function getImagePair(slug: string): ImagePair | undefined {
  return byPairSlug.get(slug);
}
