/**
 * The guides and conversion pages, as short entries for the search palette. It is loaded with the palette's results, so
 * it holds titles and search words only and must not import `content/guides.ts`, which has the full text of every guide.
 * `apps/web/tests/search-pages.test.ts` fails when a guide is missing here or its title differs.
 */
import { IMAGE_PAIRS, PDF_SIZE_PAIRS, type SearchPage } from "@toolwright/tools";

const guide = (slug: string, title: string, keywords: string[] = []): SearchPage => ({ href: `/guides/${slug}`, title, keywords });

export const GUIDE_PAGES: readonly SearchPage[] = [
  guide("compress-pdf-without-uploading", "How to compress a PDF without uploading it", ["shrink pdf", "smaller pdf"]),
  guide("reduce-pdf-size-under-1-mb", "How to reduce a PDF's size to under 1 MB", ["compress pdf", "shrink pdf", "pdf too big", "1mb"]),
  guide("how-to-resize-a-pdf", "How to resize a PDF for free", ["resize pdf", "page size", "a4", "pdf too big"]),
  guide("how-to-make-a-gif-shorter", "How to make a GIF shorter", ["trim gif", "shorten gif", "cut gif"]),
  guide("merge-pdf-without-uploading", "How to merge PDF files without uploading them", ["combine pdf", "join pdf"]),
  guide("what-is-exif-data", "What EXIF data is, and how to remove it from your photos", ["metadata", "photo metadata"]),
  guide("jpg-vs-png-vs-webp", "JPG vs PNG vs WebP: which image format should you use?", ["image formats", "jpeg"]),
  guide("does-this-tool-upload-my-files", "How to tell whether an online tool uploads your files", ["privacy", "network tab"]),
  guide("which-online-tools-upload-your-files", "Which online PDF and image tools upload your files? We measured 15", ["privacy", "upload test"]),
  guide("cidr-notation-and-subnet-masks", "CIDR notation and subnet masks explained, with a table", ["ip address", "network"]),
  guide("how-to-read-a-jwt-safely", "How to read a JWT safely", ["decode jwt"]),
  guide("regex-cheat-sheet-for-javascript", "Regex cheat sheet for JavaScript", ["regular expressions"]),
  guide("cron-syntax-with-examples", "Cron syntax with examples", ["crontab", "schedule"]),
  guide("base64-explained", "Base64 explained", ["encoding"]),
  guide("sign-pdf-without-uploading", "How to sign a PDF without uploading it", ["e-sign", "signature"]),
  guide("pdf-to-jpg-which-dpi-to-pick", "PDF to JPG: which DPI should you pick?", ["resolution", "pdf to image"]),
  guide("how-to-redact-a-pdf-properly", "How to redact a PDF properly", ["black out", "hide text"]),
  guide("remove-location-data-from-photos", "Remove location data from a photo before sharing it", ["gps", "exif", "metadata"]),
];

export const CONVERSION_PAGES: readonly SearchPage[] = [...IMAGE_PAIRS, ...PDF_SIZE_PAIRS].map((p) => ({ href: `/convert/${p.slug}`, title: p.name, keywords: [p.primaryKeyword] }));
