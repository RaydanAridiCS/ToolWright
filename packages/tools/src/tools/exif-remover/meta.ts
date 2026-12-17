import { EyeOff } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "exif-remover",
  name: "EXIF & Metadata Remover",
  tagline: "Strip GPS location and camera data from photos, losslessly.",
  description:
    "Remove EXIF, GPS, XMP, Content Credentials and comment metadata from JPEG, PNG and WebP images before you share them. The pixel data is copied byte-for-byte, so quality never changes. Files stay on your device.",
  primaryKeyword: "remove exif data",
  seoTitle: "Remove EXIF Data from Photos Online, Free",
  seoDescription:
    "Strip GPS location, camera details and other metadata from JPEG, PNG and WebP photos without recompressing them. Private: nothing is uploaded.",
  answer:
    "EXIF & Metadata Remover helps you remove EXIF data: it strips GPS, XMP and comment metadata from JPEG, PNG and WebP images before you share them. The pixels are copied byte for byte, so quality does not change. Your files stay on your device.",
  category: "image",
  keywords: ["remove exif", "strip metadata", "remove gps from photo", "exif remover", "photo privacy", "delete image metadata", "content credentials"],
  icon: EyeOff,
  popular: true,
  goodToKnow: [
    { label: "Formats", text: "JPEG, PNG and WebP, recognised from the file's first bytes rather than its name. GIF and BMP are refused. Each file can be up to 200 MB." },
    { label: "Pixels untouched", text: "Image data is copied byte for byte and not re-encoded, so picture quality does not change." },
    { label: "What goes", text: "JPEG: comments and every application block from APP1 to APP15 (EXIF, XMP, Photoshop/IPTC and any other vendor block), except the Adobe block and the colour profile that is kept by default. PNG: text chunks, EXIF, modification time, pixel-size, digital-signature (dSIG) and iDOT chunks. WebP: EXIF and XMP." },
    { label: "Content Credentials", text: "The signed note about who or what made a picture (C2PA) is removed from all three formats by default, and a switch keeps it. Removing it leaves any invisible watermark in the picture itself as it was." },
    { label: "Colour profile", text: "The ICC colour profile is kept by default and can be removed with a switch." },
  ],
  uses: [
    "Strip location and camera details from a photo before you post it.",
    "Clean a batch of images and download them as one ZIP.",
    "See which metadata a photo carried, listed with the size of each item.",
  ],
  howTo: ["Drop one or more photos.", "See what was removed from each photo.", "Download the cleaned copies."],
  faq: [
    { question: "Does removing metadata reduce image quality?", answer: "No. Unlike re-saving an image, this tool deletes only the metadata segments and copies the image data unchanged, so the picture is identical." },
    { question: "What gets removed?", answer: "EXIF (camera, date and GPS location), XMP, IPTC/Photoshop data, Content Credentials, comments and other embedded metadata blocks (see What goes for each format). By default the embedded color profile is kept so colors still look right; you can remove it too." },
    { question: "What are Content Credentials, and why are they removed?", answer: "They are a signed record, also called C2PA, that some cameras, editors and AI tools put in a picture to say who or what made it and how it was edited. It can name a person or a tool, so it goes with the other metadata. Turn on Keep Content Credentials if the people who get the picture should be able to see where it came from." },
    { question: "Which image formats are supported?", answer: "JPEG, PNG and WebP files. Formats such as HEIC, GIF or RAW photos are not supported for lossless metadata stripping." },
    { question: "Can I strip EXIF data from several photos at once?", answer: "Yes. Drop multiple photos and download them one by one or all together as a single ZIP file, all processed locally in your browser." },
  ],
  nextStep: { slug: "exif-viewer", text: "Want to see what a photo reveals first? Open it in the EXIF Viewer." },
  related: ["exif-viewer", "heic-to-jpg", "image-compressor", "pdf-metadata-editor", "hide-part-of-image"],
});
