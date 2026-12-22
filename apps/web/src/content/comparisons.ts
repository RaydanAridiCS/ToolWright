import { z } from "zod";
import { SITE } from "../lib/site";

/**
 * Sourced, dated comparison data for /compare, /compare/[competitor], and the compact comparison block
 * on PDF and image tool pages.
 *
 * Rules (see docs/seo.md, "Comparison pages"):
 * - Facts only, each with a sourceUrl and an ISO checked date.
 * - No adjectives about other companies, no logos, no guesses.
 * - If a fact is not stated on their site, write "Not stated on their site (checked YYYY-MM-DD)."
 * - Re-check every 6 months (enforced by apps/web/tests/comparisons.test.ts).
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const sourceUrlSchema = z
  .string()
  .min(1, "Source URL is required")
  .refine((u) => u.startsWith("/") || /^https:\/\/[^\s]+$/.test(u), "Source must be an https:// URL or an internal /path");

export const comparisonBasisSchema = z.enum(["their-page", "measured"]);
export type ComparisonBasis = z.infer<typeof comparisonBasisSchema>;

export const competitorKindSchema = z.enum(["pdf", "image", "convert"]);
export type CompetitorKind = z.infer<typeof competitorKindSchema>;

/**
 * Factual visual cue for comparison cells (rendered using Workshop Ledger semantic tokens):
 * - "advantage": local processing, no account, no cap, no watermark, offline browser use, or open source
 * - "mixed": hybrid model (for example web upload plus desktop offline app, or free with ads / optional account)
 * - "limited": server-only upload, daily/task caps, or account required for key features
 * - "neutral": not stated on the service's published pages
 */
export const comparisonVerdictSchema = z.enum(["advantage", "mixed", "limited", "neutral"]);
export type ComparisonVerdict = z.infer<typeof comparisonVerdictSchema>;

export const competitorFaqSchema = z.object({
  question: z.string().min(10).max(160).endsWith("?"),
  answer: z.string().min(40).max(420),
});

export const competitorSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2).max(60),
  site: z.string().url().startsWith("https://"),
  kind: competitorKindSchema,
  /** SEO title for /compare/[id]: 25-47 chars, containing both "alternative" and "vs". */
  seoTitle: z.string().min(25).max(47),
  /** H1 for /compare/[id]: "<Name> alternative that never uploads your file". */
  h1: z.string().min(20).max(90),
  /** Meta description for /compare/[id]: 110-160 chars. */
  seoDescription: z.string().min(110).max(160),
  /** Answer-first intro paragraph (2-3 sentences: what is the same, what is different). */
  answer: z.string().min(100).max(420),
  /** Factual summary of where this service stands out (sourced, no adjectives). */
  strengths: z.object({
    text: z.string().min(20).max(400),
    sourceUrl: sourceUrlSchema,
    checked: isoDate,
  }),
  /** Concrete sourced bullet items for "Where <Name> is the better choice". */
  betterChoice: z.array(
    z.object({
      text: z.string().min(12).max(220),
      sourceUrl: sourceUrlSchema,
      checked: isoDate,
    }),
  ).min(2).max(6),
  /** Slugs of Toolwright tools that handle the same jobs. */
  matchingTools: z.array(z.string().min(2)).min(3).max(10),
  /** Competitor-specific FAQs (rendered on the page and in FAQPage JSON-LD). */
  faq: z.array(competitorFaqSchema).min(3).max(6),
});
export type Competitor = z.infer<typeof competitorSchema>;

export const comparisonRowSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  label: z.string().min(3).max(80),
});
export type ComparisonRow = z.infer<typeof comparisonRowSchema>;

export const comparisonClaimSchema = z
  .object({
    competitorId: z.string().min(1),
    rowId: z.string().min(1),
    /** Short factual stamp shown in color above the detail text (e.g. "In-browser", "Server upload", "Not stated"). */
    tag: z.string().min(2).max(32),
    verdict: comparisonVerdictSchema,
    text: z.string().min(3).max(360),
    sourceUrl: sourceUrlSchema,
    checked: isoDate,
    basis: comparisonBasisSchema,
    /** Relative path inside docs/research/upload-test/ when basis is "measured". */
    measurementFile: z.string().min(1).optional(),
  })
  .refine((c) => c.basis !== "measured" || Boolean(c.measurementFile), {
    message: 'Claims with basis "measured" must name a measurementFile in docs/research/upload-test/.',
  });
export type ComparisonClaim = z.infer<typeof comparisonClaimSchema>;

export const comparisonDataSchema = z.object({
  competitors: z.array(competitorSchema).min(1),
  rows: z.array(comparisonRowSchema).min(1),
  claims: z.array(comparisonClaimSchema).min(1),
});
export type ComparisonData = z.infer<typeof comparisonDataSchema>;

/** Banned judgmental adjectives and disparaging words in comparison copy. */
export const COMPARISON_BANNED_PATTERN =
  /\b(slow|slower|slowest|unsafe|insecure|bad|worse|worst|risky|riskier|spyware|malware|sketchy|shady|evil|predatory|bloat|bloated|inferior|garbage|trash|creepy|terrible|horrible|scam)\b/i;

export const COMPARISON_MAX_AGE_DAYS = 183;

export const TOOLWRIGHT_COLUMN_ID = "toolwright";

/** Row IDs shown in the compact comparison block on PDF and image tool pages (Task 006). */
export const COMPACT_ROW_IDS = ["processing", "free-limits", "watermark"] as const;

const RAW_COMPARISON_DATA: ComparisonData = {
  competitors: [
    {
      id: "ilovepdf",
      name: "iLovePDF",
      site: "https://www.ilovepdf.com",
      kind: "pdf",
      seoTitle: "iLovePDF Alternative: Toolwright vs iLovePDF",
      h1: "iLovePDF alternative that never uploads your file",
      seoDescription:
        "Compare Toolwright vs iLovePDF on file uploads, free per-task limits, accounts, offline use and source code. Every fact is linked and dated.",
      answer:
        "Both Toolwright and iLovePDF merge, split, compress, rotate, sign and convert PDFs in a web browser. The architectural difference is where the work runs: Toolwright processes every PDF locally in your tab with no upload, no account and no daily cap, while iLovePDF web tools upload files to iLovePDF servers and publish per-task limits on the Basic Free plan.",
      strengths: {
        text: "Offers Office-to-PDF and PDF-to-Office conversions (Word, PowerPoint and Excel), OCR PDF, Digital Signatures, Workflows, a Desktop App for Mac and Windows, a Mobile App for iOS and Android, ISO27001 certification and an API.",
        sourceUrl: "https://www.ilovepdf.com/pricing",
        checked: "2026-12-11",
      },
      betterChoice: [
        {
          text: "You want a native Desktop App for Mac or Windows, or a Mobile App for iOS and Android.",
          sourceUrl: "https://www.ilovepdf.com/pricing",
          checked: "2026-12-11",
        },
        {
          text: "You need PowerPoint-to-PDF, Excel-to-PDF, or certificate-based Digital Signatures.",
          sourceUrl: "https://www.ilovepdf.com/pricing",
          checked: "2026-12-11",
        },
        {
          text: "Your team requires ISO27001 certification, automated Workflows, or a server API.",
          sourceUrl: "https://www.ilovepdf.com/pricing",
          checked: "2026-12-11",
        },
      ],
      matchingTools: [
        "merge-pdf",
        "compress-pdf",
        "split-pdf",
        "pdf-to-word",
        "word-to-pdf",
        "pdf-to-excel",
        "sign-pdf",
        "ocr-pdf",
      ],
      faq: [
        {
          question: "Does Toolwright upload PDFs like iLovePDF web tools?",
          answer:
            "No. Toolwright runs PDF merging, splitting, compression, signing and conversion inside your browser tab, enforced by a Content-Security-Policy (connect-src 'self'). iLovePDF's security page states its web tools upload files to servers (EEA by default) and delete them within 2 hours, except signed documents.",
        },
        {
          question: "Does Toolwright have per-task file limits like iLovePDF Basic Free?",
          answer:
            "Not tiered ones. Toolwright has no account tiers and no paid upgrades, so its limits are the same for everyone: Merge PDF takes PDFs of up to 500 MB each, and Compress PDF takes one PDF of up to 300 MB. iLovePDF's pricing page lists Basic Free limits such as 25 files / 100 MB for Merge PDF and 2 files / 200 MB for Compress PDF.",
        },
        {
          question: "Can I verify that Toolwright works without uploading?",
          answer:
            "Yes. Open DevTools Network tab before dropping a PDF, run any Toolwright PDF tool, and check that zero requests leave your browser. You can also use a tool once, turn on airplane mode and use it again.",
        },
      ],
    },
    {
      id: "smallpdf",
      name: "Smallpdf",
      site: "https://smallpdf.com",
      kind: "pdf",
      seoTitle: "Smallpdf Alternative: Toolwright vs Smallpdf",
      h1: "Smallpdf alternative that never uploads your file",
      seoDescription:
        "Compare Toolwright vs Smallpdf on file uploads, daily download limits, accounts, offline use and pricing tiers. Every fact is sourced and dated.",
      answer:
        "Both Toolwright and Smallpdf handle everyday PDF jobs — merging, compressing, splitting, converting, signing and OCR — directly in a browser. Toolwright runs those jobs on your device with no upload, no account and no daily download limit, whereas Smallpdf's web tools upload files to its servers (deleted after one hour unless saved, per its PDF Reader page) and cap standard Free tools with a daily download limit.",
      strengths: {
        text: "Offers 30+ PDF tools including Office-to-PDF and PDF-to-Office conversions, PDF/A conversion, OCR, AI PDF assistant tools (Chat with PDF, Summarizer, Translate), Sign.com e-signature requests, a Windows desktop app, mobile apps and Team billing.",
        sourceUrl: "https://smallpdf.com/pricing",
        checked: "2026-12-13",
      },
      betterChoice: [
        {
          text: "You need AI PDF tools such as Chat with PDF, AI Summarizer, Translate PDF, or AI Question Generator.",
          sourceUrl: "https://smallpdf.com/pricing",
          checked: "2026-12-13",
        },
        {
          text: "You send signature requests to others using Sign.com, or need PDF/A, PowerPoint, or Excel-to-PDF conversion.",
          sourceUrl: "https://smallpdf.com/pricing",
          checked: "2026-12-13",
        },
        {
          text: "You want centralized Team billing, member access management, mobile apps, or a Windows desktop app.",
          sourceUrl: "https://smallpdf.com/pricing",
          checked: "2026-12-13",
        },
      ],
      matchingTools: [
        "merge-pdf",
        "compress-pdf",
        "split-pdf",
        "pdf-to-word",
        "word-to-pdf",
        "pdf-to-excel",
        "edit-pdf",
        "ocr-pdf",
      ],
      faq: [
        {
          question: "Does Toolwright have a daily download limit like Smallpdf Free?",
          answer:
            "No. Toolwright has no daily download cap, no trial period and no Pro paywall. Smallpdf's pricing page lists a daily download limit on standard Free tools and puts strong compression, batch compress, batch convert, OCR for conversions and text editing on paid Pro and Team plans.",
        },
        {
          question: "Where are files processed on Toolwright vs Smallpdf?",
          answer:
            "Toolwright processes every PDF in your browser tab without uploading it. Smallpdf's PDF Reader page states that online tools upload documents over 256-bit TLS encryption and automatically delete them after one hour unless saved to a Smallpdf account.",
        },
        {
          question: "Can I use Toolwright offline without installing a desktop app?",
          answer:
            "Yes. Once a Toolwright page and its tool assets have loaded in your browser, you can disconnect from the internet and keep converting or editing PDFs on Windows, macOS, Linux, iOS or Android.",
        },
      ],
    },
    {
      id: "adobe-acrobat",
      name: "Adobe Acrobat online",
      site: "https://www.adobe.com/acrobat/online.html",
      kind: "pdf",
      seoTitle: "Adobe Acrobat Online Alternative vs Toolwright",
      h1: "Adobe Acrobat online alternative that never uploads your file",
      seoDescription:
        "Compare Toolwright vs Adobe Acrobat online on server uploads, Adobe account prompts, watermarks, offline use and source code. Sourced and dated.",
      answer:
        "Both Toolwright and Adobe Acrobat online merge, compress, split, rotate, sign and convert PDFs in a browser without adding watermarks. Toolwright runs every operation locally on your device with no account and no upload, while Adobe Acrobat online uploads files to Adobe servers (deleting them unless you sign in and save) and asks you to sign in for organizing pages, link sharing and broader tool access.",
      strengths: {
        text: "Built by the creator of the PDF format; offers 25+ online PDF and e-signing tools, online file storage and link sharing when you sign in, Acrobat AI Assistant, and Acrobat Pro.",
        sourceUrl: "https://www.adobe.com/acrobat/online.html",
        checked: "2026-12-13",
      },
      betterChoice: [
        {
          text: "You want to store files online, share them with a link and open them from any device by signing in to an Adobe account.",
          sourceUrl: "https://www.adobe.com/acrobat/online/merge-pdf.html",
          checked: "2026-12-15",
        },
        {
          text: "You use Acrobat AI Assistant to ask questions about PDFs or need Acrobat Pro desktop features.",
          sourceUrl: "https://www.adobe.com/acrobat/online.html",
          checked: "2026-12-13",
        },
      ],
      matchingTools: [
        "merge-pdf",
        "compress-pdf",
        "pdf-organizer",
        "edit-pdf",
        "sign-pdf",
        "fill-pdf-form",
        "pdf-to-word",
        "word-to-pdf",
      ],
      faq: [
        {
          question: "Do I need to sign in to organize pages or merge PDFs on Toolwright?",
          answer:
            "No. Toolwright has no accounts and never asks you to sign in for any tool, including Merge PDF, PDF Page Organizer, Edit PDF and Compress PDF. Adobe's Merge PDF online page notes that signing in is needed to organize individual pages or share files with a link.",
        },
        {
          question: "Does either Toolwright or Adobe Acrobat online add watermarks?",
          answer:
            "Neither adds a watermark on merged PDFs: Toolwright never adds watermarks on any tool, and Adobe's Merge PDF online page explicitly states 'No watermark added'.",
        },
        {
          question: "How does file privacy differ between Toolwright and Adobe Acrobat online?",
          answer:
            "Toolwright processes files locally inside your browser tab so bytes never travel to a server. Adobe's online tool pages state that online files are uploaded to Adobe servers and deleted unless you sign in and save them, and that the Acrobat desktop app compresses PDFs locally on your device.",
        },
      ],
    },
    {
      id: "pdf24",
      name: "PDF24",
      site: "https://tools.pdf24.org/en/",
      kind: "pdf",
      seoTitle: "PDF24 Alternative: Toolwright vs PDF24",
      h1: "PDF24 alternative that never uploads your file",
      seoDescription:
        "Compare Toolwright vs PDF24 on browser-only processing vs EU servers, ads, offline use across Mac/Linux/Windows and open-source code. Sourced.",
      answer:
        "Both Toolwright and PDF24 offer free PDF tools with no paywalls or artificial usage caps. Toolwright runs directly inside your browser on any operating system with no uploads, no ads and MIT open-source code, whereas PDF24's FAQ says files uploaded in its online tools go to EU servers and are deleted within one hour, the site is funded by ads, and its offline app, PDF24 Creator, is Windows-only.",
      strengths: {
        text: "Free for personal and business use with no paywalls or artificial limits, includes PDF24 Creator for offline Windows use with a virtual PDF printer, PDF/A and PDF/X output formats, and Windows Explorer context-menu integration.",
        sourceUrl: "https://tools.pdf24.org/en/creator",
        checked: "2026-12-13",
      },
      betterChoice: [
        {
          text: "You want a Windows desktop suite with a virtual PDF printer and File Explorer context-menu actions.",
          sourceUrl: "https://tools.pdf24.org/en/creator",
          checked: "2026-12-13",
        },
        {
          text: "You need PDF/A or PDF/X output formats, or automatic conversion of Word and Excel documents to PDF on Windows.",
          sourceUrl: "https://tools.pdf24.org/en/creator",
          checked: "2026-12-15",
        },
        {
          text: "You are working on a low-memory device and want PDFs merged on PDF24's servers, which its Merge PDF page says does not take up your system's resources.",
          sourceUrl: "https://tools.pdf24.org/en/merge-pdf",
          checked: "2026-12-15",
        },
      ],
      matchingTools: [
        "merge-pdf",
        "compress-pdf",
        "split-pdf",
        "pdf-organizer",
        "pdf-to-images",
        "ocr-pdf",
        "protect-pdf",
        "redact-pdf",
      ],
      faq: [
        {
          question: "How is Toolwright different from PDF24 if both are free?",
          answer:
            "PDF24's FAQ says files uploaded in its online tools go to EU servers and are deleted within one hour; some of its tools, such as Compare PDF, say they run in the browser. The site is funded by ads and its offline app is Windows-only. Toolwright runs inside the browser itself on Windows, macOS, Linux and mobile with zero uploads, no ads and MIT open-source code.",
        },
        {
          question: "Does Toolwright work offline on macOS and Linux too?",
          answer:
            "Yes. Because Toolwright runs in the web browser, offline local processing works on macOS, Linux, Windows, ChromeOS and mobile once you have used a tool online, without installing a Windows executable.",
        },
        {
          question: "Is Toolwright's code inspectable?",
          answer:
            "Yes. Toolwright's full source code is published on GitHub under the MIT license. PDF24's FAQ does not state that its source code is open source.",
        },
      ],
    },
    {
      id: "tinypng",
      name: "TinyPNG",
      site: "https://tinypng.com",
      kind: "image",
      seoTitle: "TinyPNG Alternative: Toolwright vs TinyPNG",
      h1: "TinyPNG alternative that never uploads your file",
      seoDescription:
        "Compare Toolwright vs TinyPNG on image uploads, the 20-image / 5 MB Web Free limit, accounts, offline use and source code. Sourced and dated.",
      answer:
        "Both Toolwright and TinyPNG compress and convert PNG, JPEG, WebP and HEIC images in the browser. Toolwright runs every job locally on your device with no 5 MB or 20-image cap and no upload, while TinyPNG's terms state images are uploaded to the Service and deleted within 48 hours, with Web Free capped at 20 compressions per session and 5 MB per image.",
      strengths: {
        text: "Supports AVIF, JPEG XL, WebP, PNG, JPEG, HEIC and SVG, plus background removals, a detailed image analyzer, official WordPress and Figma plugins, an image optimization CDN and a Developer API.",
        sourceUrl: "https://tinypng.com/pricing",
        checked: "2026-12-11",
      },
      betterChoice: [
        {
          text: "You need JPEG XL output, background removals, or an automated image optimization CDN.",
          sourceUrl: "https://tinypng.com/pricing",
          checked: "2026-12-11",
        },
        {
          text: "You want official WordPress or Figma plugins or a hosted Developer API.",
          sourceUrl: "https://tinypng.com/pricing",
          checked: "2026-12-11",
        },
        {
          text: "You want Web Pro's 75 MB per-image limit and ad-free use, or Web Ultra's 150 MB limit and unlimited conversions.",
          sourceUrl: "https://tinypng.com/pricing",
          checked: "2026-12-15",
        },
      ],
      matchingTools: [
        "image-compressor",
        "image-target-size",
        "image-converter",
        "image-resizer",
        "heic-to-jpg",
        "exif-remover",
        "svg-optimizer",
      ],
      faq: [
        {
          question: "Does Toolwright cap images at 5 MB or 20 files like TinyPNG Web Free?",
          answer:
            "No. Toolwright has no 5 MB per-image ceiling, no 20-image session cap and no paid Pro tier. In Image Compressor each file can be up to 200 MB and 100 million pixels. TinyPNG's pricing page lists 20 compressions per session and 5 MB per image on Web Free (75 MB on paid Web Pro).",
        },
        {
          question: "Are my photos uploaded when I compress them on Toolwright?",
          answer:
            "No. Compression, resizing, format conversion, HEIC decoding and EXIF removal run inside your browser tab so personal photos never leave your device. TinyPNG's terms state images uploaded to the Service are temporarily stored, optimized and deleted within 48 hours.",
        },
        {
          question: "Can Toolwright compress an image to a specific kilobyte target?",
          answer:
            "Yes. Compress to Target Size searches quality and optional dimensions locally in your browser to fit under a target KB or MB limit without ever returning a file larger than the input.",
        },
      ],
    },
  ],
  rows: [
    { id: "processing", label: "Where your file is processed" },
    { id: "account", label: "Account needed" },
    { id: "free-limits", label: "Free limits" },
    { id: "watermark", label: "Watermark on free results" },
    { id: "offline", label: "Works offline after loading" },
    { id: "source-code", label: "Source code" },
  ],
  claims: [
    // Toolwright
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "processing",
      tag: "In-browser only",
      verdict: "advantage",
      text: "In your browser on your own device; enforced by Content-Security-Policy (connect-src 'self').",
      sourceUrl: "/privacy",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "account",
      tag: "No account",
      verdict: "advantage",
      text: "No accounts, no login and no cookies.",
      sourceUrl: "/privacy",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "free-limits",
      tag: "No daily caps",
      verdict: "advantage",
      text: "No daily caps or paid tiers; device memory and browser tab limits apply instead of server quotas.",
      sourceUrl: SITE.repo,
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "watermark",
      tag: "No watermark",
      verdict: "advantage",
      text: "No watermark added to any output.",
      sourceUrl: SITE.repo,
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "offline",
      tag: "Offline in browser",
      verdict: "advantage",
      text: "Yes, after the page and tool assets have loaded.",
      sourceUrl: "/privacy",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "source-code",
      tag: "MIT open source",
      verdict: "advantage",
      text: "Open source under the MIT license on GitHub.",
      sourceUrl: SITE.repo,
      checked: "2026-12-11",
      basis: "their-page",
    },

    // iLovePDF
    {
      competitorId: "ilovepdf",
      rowId: "processing",
      tag: "Web upload · desktop local",
      verdict: "mixed",
      text: "Web tools upload files to iLovePDF servers (in the EEA by default) and delete them within 2 hours, except signed documents, which are kept; the Desktop app processes locally on Windows or macOS.",
      sourceUrl: "https://www.ilovepdf.com/help/security",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "account",
      tag: "Account tiers",
      verdict: "mixed",
      text: "Lists three account tiers (Basic Free, Premium and Business) on the pricing page.",
      sourceUrl: "https://www.ilovepdf.com/pricing",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "free-limits",
      tag: "Per-task caps",
      verdict: "limited",
      text: "Basic (Free) lists per-task caps such as Merge PDF up to 25 files / 100 MB, Split PDF 1 file / 100 MB, and Compress PDF up to 2 files / 200 MB; paid Premium raises limits and adds an ad-free experience.",
      sourceUrl: "https://www.ilovepdf.com/pricing",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "watermark",
      tag: "Not stated",
      verdict: "neutral",
      text: "Not stated on their site (checked 2026-12-11).",
      sourceUrl: "https://www.ilovepdf.com/pricing",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "offline",
      tag: "Desktop app only",
      verdict: "mixed",
      text: "Web tools send files to iLovePDF servers; local processing on Windows or macOS is provided through the iLovePDF Desktop application.",
      sourceUrl: "https://www.ilovepdf.com/help/security",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "source-code",
      tag: "Not stated",
      verdict: "neutral",
      text: "Not stated on their site (checked 2026-12-11).",
      sourceUrl: "https://www.ilovepdf.com/help/security",
      checked: "2026-12-11",
      basis: "their-page",
    },

    // Smallpdf
    {
      competitorId: "smallpdf",
      rowId: "processing",
      tag: "Server upload",
      verdict: "limited",
      text: "PDF Reader page: documents are protected by 256-bit TLS encryption during transfer and deleted after one hour unless saved to a Smallpdf account. The privacy notice gives one hour for signed-in users and \"a reasonable period of time\" after last opening for visitors without an account.",
      sourceUrl: "https://smallpdf.com/pdf-reader",
      checked: "2026-12-15",
      basis: "their-page",
    },
    {
      competitorId: "smallpdf",
      rowId: "account",
      tag: "Account tiers",
      verdict: "mixed",
      text: "Lists Free, Pro and Team plans; sharing files requires a free account, and Sign.com free accounts are limited to 2 documents a month.",
      sourceUrl: "https://smallpdf.com/pricing",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "smallpdf",
      rowId: "free-limits",
      tag: "Daily download cap",
      verdict: "limited",
      text: "Free plan lists 30+ document tools with a daily download limit on standard tools; paid Pro and Team plans unlock unlimited downloads, strong compression, batch tools, OCR for conversions and text editing.",
      sourceUrl: "https://smallpdf.com/pricing",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "smallpdf",
      rowId: "watermark",
      tag: "No watermark",
      verdict: "advantage",
      text: "Smallpdf's PDF Maker article states \"No watermarks, even on the free version\".",
      sourceUrl: "https://smallpdf.com/blog/pdf-maker",
      checked: "2026-12-15",
      basis: "their-page",
    },
    {
      competitorId: "smallpdf",
      rowId: "offline",
      tag: "Windows app only",
      verdict: "mixed",
      text: "Online tools upload to Smallpdf servers; offline PDF viewing and work are offered through the Smallpdf Windows desktop app.",
      sourceUrl: "https://smallpdf.com/pdf-reader",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "smallpdf",
      rowId: "source-code",
      tag: "Not stated",
      verdict: "neutral",
      text: "Not stated on their site (checked 2026-12-13).",
      sourceUrl: "https://smallpdf.com/privacy",
      checked: "2026-12-13",
      basis: "their-page",
    },

    // Adobe Acrobat online
    {
      competitorId: "adobe-acrobat",
      rowId: "processing",
      tag: "Web upload · desktop local",
      verdict: "mixed",
      text: "Online tools upload files to Adobe servers and delete them unless you sign in and save them; the Adobe Acrobat desktop app keeps files locally on your device.",
      sourceUrl: "https://www.adobe.com/acrobat/online/merge-pdf.html",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "adobe-acrobat",
      rowId: "account",
      tag: "Sign-in for more tools",
      verdict: "mixed",
      text: "Merge and compress pages let you download without signing in; organizing pages, link sharing, cloud storage and trying 25+ tools ask you to sign in.",
      sourceUrl: "https://www.adobe.com/acrobat/online/merge-pdf.html",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "adobe-acrobat",
      rowId: "free-limits",
      tag: "Free online · Pro tier",
      verdict: "mixed",
      text: "The merge page states Free with no subscription required. The compress page says it is free with limited use, and that unlimited compression, batch processing and advanced settings need a paid Acrobat plan.",
      sourceUrl: "https://www.adobe.com/acrobat/online/compress-pdf.html",
      checked: "2026-12-15",
      basis: "their-page",
    },
    {
      competitorId: "adobe-acrobat",
      rowId: "watermark",
      tag: "No watermark",
      verdict: "advantage",
      text: "Merge PDF online page explicitly states \"No watermark added\".",
      sourceUrl: "https://www.adobe.com/acrobat/online/merge-pdf.html",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "adobe-acrobat",
      rowId: "offline",
      tag: "Desktop app only",
      verdict: "mixed",
      text: "Online tools run in the browser via Adobe servers; local offline processing on your device is provided through the Adobe Acrobat desktop app.",
      sourceUrl: "https://www.adobe.com/acrobat/online/compress-pdf.html",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "adobe-acrobat",
      rowId: "source-code",
      tag: "Not stated",
      verdict: "neutral",
      text: "Not stated on their site (checked 2026-12-13).",
      sourceUrl: "https://www.adobe.com/acrobat/online.html",
      checked: "2026-12-13",
      basis: "their-page",
    },

    // PDF24
    {
      competitorId: "pdf24",
      rowId: "processing",
      tag: "Upload or in-browser by tool",
      verdict: "mixed",
      text: "FAQ: file transfers are encrypted, processing servers are in EU data centers and files are deleted within one hour (or by hand at once). Some tools, such as Compare PDF, state that they run in the browser without uploading; PDF24 Creator runs locally on Windows.",
      sourceUrl: "https://tools.pdf24.org/en/faq",
      checked: "2026-12-15",
      basis: "their-page",
    },
    {
      competitorId: "pdf24",
      rowId: "account",
      tag: "No subscription",
      verdict: "advantage",
      text: "FAQ states the online tools and PDF24 Creator are free without subscriptions or paywalls.",
      sourceUrl: "https://tools.pdf24.org/en/faq",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "pdf24",
      rowId: "free-limits",
      tag: "No limits · ad-funded",
      verdict: "mixed",
      text: "FAQ states all PDF24 online tools and PDF24 Creator are 100% free with no artificial limits for personal and business use, funded by advertising on the web pages.",
      sourceUrl: "https://tools.pdf24.org/en/faq",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "pdf24",
      rowId: "watermark",
      tag: "Not stated",
      verdict: "neutral",
      text: "Not stated on their site (checked 2026-12-13).",
      sourceUrl: "https://tools.pdf24.org/en/faq",
      checked: "2026-12-13",
      basis: "their-page",
    },
    {
      competitorId: "pdf24",
      rowId: "offline",
      tag: "Windows app only",
      verdict: "mixed",
      text: "Offline local processing is available on Windows by installing PDF24 Creator, which its page says works offline with files remaining on your computer.",
      sourceUrl: "https://tools.pdf24.org/en/creator",
      checked: "2026-12-15",
      basis: "their-page",
    },
    {
      competitorId: "pdf24",
      rowId: "source-code",
      tag: "Not stated",
      verdict: "neutral",
      text: "Not stated on their site (checked 2026-12-13).",
      sourceUrl: "https://tools.pdf24.org/en/faq",
      checked: "2026-12-13",
      basis: "their-page",
    },

    // TinyPNG
    {
      competitorId: "tinypng",
      rowId: "processing",
      tag: "Server upload (48 h)",
      verdict: "limited",
      text: "Terms state that images uploaded to the Service are temporarily stored, optimized and deleted within 48 hours.",
      sourceUrl: "https://tinypng.com/terms",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "account",
      tag: "Login for paid tier",
      verdict: "mixed",
      text: "Home page drop zone accepts up to 20 images, max 5 MB each; paid features require logging in to a paid account.",
      sourceUrl: "https://tinypng.com/",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "free-limits",
      tag: "20 files · 5 MB cap",
      verdict: "limited",
      text: "Web Free ($0): up to 20 compressions per session, 5 MB per image, 3 conversions per session and up to 150 background removals a month, up to HD (limited to 5 a day on Web Free). Paid Web Pro raises the limit to 75 MB and removes ads.",
      sourceUrl: "https://tinypng.com/pricing",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "watermark",
      tag: "Not stated",
      verdict: "neutral",
      text: "Not stated on their site (checked 2026-12-11).",
      sourceUrl: "https://tinypng.com/pricing",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "offline",
      tag: "Upload to Service",
      verdict: "limited",
      text: "Terms state that images are uploaded to the Service, temporarily stored, optimized and deleted within 48 hours.",
      sourceUrl: "https://tinypng.com/terms",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "source-code",
      tag: "Not stated",
      verdict: "neutral",
      text: "Not stated on their site (checked 2026-12-11).",
      sourceUrl: "https://tinypng.com/terms",
      checked: "2026-12-11",
      basis: "their-page",
    },
  ],
};

export const COMPARISON_DATA: ComparisonData = comparisonDataSchema.parse(RAW_COMPARISON_DATA);

export const COMPARE_FAQ: { question: string; answer: string }[] = [
  {
    question: "Does uploading a file to an online tool mean the service misuses it?",
    answer:
      "No. Server-side processing is a normal architecture, and many established services publish deletion windows and security certifications. The difference is simply whether a copy of your file travels to another machine at all.",
  },
  {
    question: "How can I check where a website processes my file?",
    answer:
      "Open your browser's developer tools, switch to the Network tab, clear it and run the tool with a test file. A browser-only tool sends no request carrying your file, and keeps working if you use it once, switch to Offline and use it again.",
  },
  {
    question: "How often are the facts in this table re-checked?",
    answer:
      "Every cell carries a source link and a checked date. Our test suite fails if any entry is older than six months, so limits and pricing statements are checked again at least twice a year.",
  },
];

export function competitorById(id: string, data: ComparisonData = COMPARISON_DATA): Competitor | undefined {
  return data.competitors.find((c) => c.id === id);
}

export function competitorsByKind(kind: CompetitorKind, data: ComparisonData = COMPARISON_DATA): Competitor[] {
  return data.competitors.filter((c) => c.kind === kind);
}

export function claimFor(data: ComparisonData, competitorId: string, rowId: string): ComparisonClaim | undefined {
  return data.claims.find((c) => c.competitorId === competitorId && c.rowId === rowId);
}

export interface ComparisonSourceEntry {
  url: string;
  label: string;
  checked: string;
  basis: ComparisonBasis;
}

function sourceLabelFor(url: string): string {
  if (url === "/privacy") return "Toolwright — How privacy works";
  if (url === SITE.repo) return "Toolwright — GitHub repository (MIT license)";
  return url.replace(/^https:\/\//, "");
}

/** Collect unique sources for either all competitors or a filtered subset of competitor IDs. */
export function uniqueSources(
  data: ComparisonData,
  options: { competitorIds?: readonly string[]; rowIds?: readonly string[] } = {},
): ComparisonSourceEntry[] {
  const seen = new Map<string, ComparisonSourceEntry>();
  const colSet = options.competitorIds ? new Set([TOOLWRIGHT_COLUMN_ID, ...options.competitorIds]) : null;
  const rowSet = options.rowIds ? new Set(options.rowIds) : null;

  const add = (url: string, checked: string, basis: ComparisonBasis) => {
    const existing = seen.get(url);
    if (!existing || checked > existing.checked) {
      seen.set(url, { url, label: sourceLabelFor(url), checked, basis });
    }
  };

  for (const c of data.claims) {
    if (colSet && !colSet.has(c.competitorId)) continue;
    if (rowSet && !rowSet.has(c.rowId)) continue;
    add(c.sourceUrl, c.checked, c.basis);
  }
  for (const comp of data.competitors) {
    if (colSet && !colSet.has(comp.id)) continue;
    if (!rowSet) {
      add(comp.strengths.sourceUrl, comp.strengths.checked, "their-page");
      for (const item of comp.betterChoice) {
        add(item.sourceUrl, item.checked, "their-page");
      }
    }
  }
  return Array.from(seen.values());
}

/**
 * Validate comparison data for schema conformance, completeness, freshness, banned words, SEO length rules
 * and measured-file existence. Returns an array of plain-English errors (empty means valid).
 */
export function validateComparisonData(
  input: unknown,
  options: { now?: Date; measurementExists?: (filename: string) => boolean } = {},
): string[] {
  const parsed = comparisonDataSchema.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => `${i.path.join(".") || "root"}: ${i.message}`);
  }
  const data = parsed.data;
  const now = options.now ?? new Date();
  const maxAgeMs = COMPARISON_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const errors: string[] = [];

  const checkDate = (label: string, dateStr: string) => {
    const t = Date.parse(`${dateStr}T00:00:00Z`);
    if (Number.isNaN(t)) {
      errors.push(`${label}: invalid date ${dateStr}`);
      return;
    }
    if (now.getTime() - t > maxAgeMs) {
      errors.push(`${label}: checked date ${dateStr} is older than ${COMPARISON_MAX_AGE_DAYS} days`);
    }
  };

  const checkText = (label: string, text: string) => {
    const match = COMPARISON_BANNED_PATTERN.exec(text);
    if (match) errors.push(`${label}: contains banned word "${match[0]}"`);
  };

  const columnIds = [TOOLWRIGHT_COLUMN_ID, ...data.competitors.map((c) => c.id)];
  for (const col of columnIds) {
    for (const row of data.rows) {
      if (!claimFor(data, col, row.id)) {
        errors.push(`Missing claim for ${col} / ${row.id}`);
      }
    }
  }

  for (const comp of data.competitors) {
    checkDate(`${comp.id}.strengths`, comp.strengths.checked);
    checkText(`${comp.id}.strengths`, comp.strengths.text);
    checkText(`${comp.id}.seoTitle`, comp.seoTitle);
    checkText(`${comp.id}.h1`, comp.h1);
    checkText(`${comp.id}.seoDescription`, comp.seoDescription);
    checkText(`${comp.id}.answer`, comp.answer);
    if (!/alternative/i.test(comp.seoTitle) || !/\bvs\b/i.test(comp.seoTitle)) {
      errors.push(`${comp.id}.seoTitle: must include both "alternative" and "vs"`);
    }
    for (const [idx, item] of comp.betterChoice.entries()) {
      checkDate(`${comp.id}.betterChoice[${idx}]`, item.checked);
      checkText(`${comp.id}.betterChoice[${idx}]`, item.text);
    }
    for (const [idx, faq] of comp.faq.entries()) {
      checkText(`${comp.id}.faq[${idx}].question`, faq.question);
      checkText(`${comp.id}.faq[${idx}].answer`, faq.answer);
    }
  }

  for (const claim of data.claims) {
    const label = `${claim.competitorId}/${claim.rowId}`;
    checkDate(label, claim.checked);
    checkText(`${label}.tag`, claim.tag);
    checkText(label, claim.text);
    if (claim.basis === "measured") {
      if (!claim.measurementFile) {
        errors.push(`${label}: measured claim missing measurementFile`);
      } else if (options.measurementExists && !options.measurementExists(claim.measurementFile)) {
        errors.push(`${label}: measurementFile "${claim.measurementFile}" not found in docs/research/upload-test/`);
      }
    }
  }

  return errors;
}
