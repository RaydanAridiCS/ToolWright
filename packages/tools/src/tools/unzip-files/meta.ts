import { FolderOpen } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "unzip-files",
  name: "Unzip Files",
  tagline: "Inspect and extract ZIP archives in your browser without uploading them.",
  description:
    "Open a .zip file locally in your browser by reading its central directory first. Browse files and folders, preview text or images safely, and download one file, a selection or the whole archive with zip-bomb and path-traversal protections.",
  primaryKeyword: "unzip files",
  seoTitle: "Unzip Files Online Free, No Upload",
  seoDescription:
    "Open and extract ZIP files in your browser without uploading. Inspect the file tree, preview text or images safely, and download one file or all.",
  answer:
    "Unzip Files reads a ZIP archive's directory in your browser without uploading it. Inspect every file and folder, preview text and images safely, and extract one file, a selection or everything. Password-protected archives are not supported.",
  category: "developer",
  keywords: [
    "unzip files online",
    "extract zip file",
    "open zip in browser",
    "zip file viewer",
    "unzip without uploading",
    "inspect zip archive",
  ],
  icon: FolderOpen,
  howTo: [
    "Drop a .zip archive onto the page. The tool reads the central directory without extracting every file up front.",
    "Filter the file list, preview text or image entries safely, and check the files you want.",
    "Click Download on one file, Download selected, or Download all to save extracted files to your device.",
  ],
  faq: [
    {
      question: "Does Unzip Files upload my archive?",
      answer: "No. Directory reading and decompression run in a local Web Worker inside your browser tab, so private archives never leave your device.",
    },
    {
      question: "Can it open password-protected ZIP files?",
      answer: "No. Unzip Files detects ZipCrypto and AES encrypted entries and tells you plainly that password-protected archives are not supported.",
    },
    {
      question: "How does it protect against zip bombs and unsafe file names?",
      answer: "It reads the central directory first, refuses entries over 256 MB or above a 100× compression ratio, feeds deflate data in small slices and stops on the first size or ratio breach, caps total extraction at 512 MB, strips ../ traversal from names, and displays HTML or SVG previews only as plain text.",
    },
    {
      question: "What archive size is supported?",
      answer: "Archives up to 500 MB and 10,000 entries, with up to 512 MB total extracted size per run. Actual memory headroom depends on your device.",
    },
  ],
  nextStep: { slug: "zip-files", text: "Need to pack files into a new archive? Create one locally with Zip Files." },
  related: ["zip-files", "base64-encoder", "hash-generator", "exif-viewer"],
});
