import { FileArchive } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "zip-files",
  name: "Zip Files",
  tagline: "Pack files or a folder into a ZIP archive in your browser. Nothing is uploaded.",
  description:
    "Create a .zip archive from individual files or a folder directly on your device. Rename archive paths, choose Store, Fast, Balanced or Maximum compression, and download one ZIP file. Everything runs locally in a browser worker with no upload.",
  primaryKeyword: "zip files",
  seoTitle: "Zip Files Online Free, No Upload",
  seoDescription:
    "Create a ZIP archive from files or a folder directly in your browser. Rename entries, choose compression level and download locally with no upload.",
  answer:
    "Zip Files packs multiple files or a folder into one .zip archive in your browser with no upload. Rename archive paths, choose Store, Fast, Balanced or Maximum compression, and download the finished ZIP up to the 500 MB browser limit.",
  category: "developer",
  keywords: [
    "zip files online",
    "create zip file",
    "make zip archive",
    "compress files to zip",
    "zip folder in browser",
    "zip files no upload",
  ],
  icon: FileArchive,
  howTo: [
    "Drop files onto the box or click Add folder to include a whole directory.",
    "Edit any file's path in the list, set the archive file name and pick Store, Fast, Balanced or Maximum compression.",
    "Click Create ZIP and download the finished .zip archive to your device.",
  ],
  faq: [
    {
      question: "Are my files uploaded to a server when creating a ZIP?",
      answer: "No. Archiving runs in a Web Worker inside your browser tab, so your files never leave your device. You can verify zero outside requests in your browser's Network tab.",
    },
    {
      question: "Which compression level should I choose?",
      answer: "Use Store (no compression) for already-compressed files such as JPG, PNG, MP4 or PDF to pack them fastest. Use Balanced (6) for text, code, JSON, CSV or office files, or Maximum (9) when saving every kilobyte matters.",
    },
    {
      question: "How large can the archive be?",
      answer: "Up to 500 MB total input and 10,000 files per archive in a browser tab. Larger archives depend on available device memory, so split very large folders into separate ZIP files.",
    },
    {
      question: "Can I add a password to the ZIP file?",
      answer: "No. Standard ZIP creation here produces unencrypted archives. If you need password protection for PDFs, use Protect PDF instead.",
    },
  ],
  nextStep: { slug: "unzip-files", text: "Need to check what is inside an archive? Inspect and extract it with Unzip Files." },
  related: ["unzip-files", "base64-encoder", "hash-generator", "merge-pdf"],
});
