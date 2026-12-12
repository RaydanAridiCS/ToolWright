import { z } from "zod";
import { SITE } from "../lib/site";

/**
 * Sourced, dated comparison data for /compare (and future per-competitor pages).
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

export const competitorSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2).max(60),
  site: z.string().url().startsWith("https://"),
  kind: competitorKindSchema,
  /** Factual summary of where this service stands out (sourced, no adjectives). */
  strengths: z.object({
    text: z.string().min(20).max(400),
    sourceUrl: sourceUrlSchema,
    checked: isoDate,
  }),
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

const RAW_COMPARISON_DATA: ComparisonData = {
  competitors: [
    {
      id: "ilovepdf",
      name: "iLovePDF",
      site: "https://www.ilovepdf.com",
      kind: "pdf",
      strengths: {
        text: "Offers Office-to-PDF and PDF-to-Office conversions (Word, PowerPoint and Excel), OCR PDF, Digital Signatures, Workflows, a Desktop App for Mac and Windows, a Mobile App for iOS and Android, ISO27001 certification and an API.",
        sourceUrl: "https://www.ilovepdf.com/pricing",
        checked: "2026-12-11",
      },
    },
    {
      id: "tinypng",
      name: "TinyPNG",
      site: "https://tinypng.com",
      kind: "image",
      strengths: {
        text: "Supports AVIF, JPEG XL, WebP, PNG, JPEG, HEIC and SVG, plus background removals, a detailed image analyzer, official WordPress and Figma plugins, an image optimization CDN and a Developer API.",
        sourceUrl: "https://tinypng.com/pricing",
        checked: "2026-12-11",
      },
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
      text: "In your browser on your own device; enforced by Content-Security-Policy (connect-src 'self').",
      sourceUrl: "/privacy",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "account",
      text: "No accounts, no login and no cookies.",
      sourceUrl: "/privacy",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "free-limits",
      text: "No daily caps or paid tiers; device memory and browser tab limits apply instead of server quotas.",
      sourceUrl: SITE.repo,
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "watermark",
      text: "No watermark added to any output.",
      sourceUrl: SITE.repo,
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "offline",
      text: "Yes, after the page and tool assets have loaded.",
      sourceUrl: "/privacy",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: TOOLWRIGHT_COLUMN_ID,
      rowId: "source-code",
      text: "Open source under the MIT license on GitHub.",
      sourceUrl: SITE.repo,
      checked: "2026-12-11",
      basis: "their-page",
    },

    // iLovePDF
    {
      competitorId: "ilovepdf",
      rowId: "processing",
      text: "Web tools upload files to iLovePDF servers (in the EEA by default) and delete them within 2 hours, except signed documents, which are kept; the Desktop app processes locally on Windows or macOS.",
      sourceUrl: "https://www.ilovepdf.com/help/security",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "account",
      text: "Lists three account tiers (Basic Free, Premium and Business) on the pricing page.",
      sourceUrl: "https://www.ilovepdf.com/pricing",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "free-limits",
      text: "Basic (Free) lists per-task caps such as Merge PDF up to 25 files / 100 MB, Split PDF 1 file / 100 MB, and Compress PDF up to 2 files / 200 MB; paid Premium raises limits and adds an ad-free experience.",
      sourceUrl: "https://www.ilovepdf.com/pricing",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "watermark",
      text: "Not stated on their site (checked 2026-12-11).",
      sourceUrl: "https://www.ilovepdf.com/pricing",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "offline",
      text: "Web tools send files to iLovePDF servers; local processing on Windows or macOS is provided through the iLovePDF Desktop application.",
      sourceUrl: "https://www.ilovepdf.com/help/security",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "ilovepdf",
      rowId: "source-code",
      text: "Not stated on their site (checked 2026-12-11).",
      sourceUrl: "https://www.ilovepdf.com/help/security",
      checked: "2026-12-11",
      basis: "their-page",
    },

    // TinyPNG
    {
      competitorId: "tinypng",
      rowId: "processing",
      text: "Terms state that images uploaded to the Service are temporarily stored, optimized and deleted within 48 hours.",
      sourceUrl: "https://tinypng.com/terms",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "account",
      text: "Home page drop zone accepts up to 20 images, max 5 MB each; paid features require logging in to a paid account.",
      sourceUrl: "https://tinypng.com/",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "free-limits",
      text: "Web Free ($0): up to 20 compressions per session, 5 MB per image, 3 conversions per session and up to 150 background removals a month, up to HD (limited to 5 a day on Web Free). Paid Web Pro raises the limit to 75 MB and removes ads.",
      sourceUrl: "https://tinypng.com/pricing",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "watermark",
      text: "Not stated on their site (checked 2026-12-11).",
      sourceUrl: "https://tinypng.com/pricing",
      checked: "2026-12-11",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "offline",
      text: "Terms state that images are uploaded to the Service, temporarily stored, optimized and deleted within 48 hours.",
      sourceUrl: "https://tinypng.com/terms",
      checked: "2026-12-12",
      basis: "their-page",
    },
    {
      competitorId: "tinypng",
      rowId: "source-code",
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
      "Open your browser's developer tools, switch to the Network tab, clear it and run the tool with a test file. A browser-only tool sends no request carrying your file, and keeps working if you switch to Offline after the page has loaded.",
  },
  {
    question: "How often are the facts in this table re-checked?",
    answer:
      "Every cell carries a source link and a checked date. Our test suite fails if any entry is older than six months, so limits and pricing statements are checked again at least twice a year.",
  },
];

export function claimFor(data: ComparisonData, competitorId: string, rowId: string): ComparisonClaim | undefined {
  return data.claims.find((c) => c.competitorId === competitorId && c.rowId === rowId);
}

export interface ComparisonSourceEntry {
  url: string;
  label: string;
  checked: string;
  basis: ComparisonBasis;
}

export function uniqueSources(data: ComparisonData): ComparisonSourceEntry[] {
  const seen = new Map<string, ComparisonSourceEntry>();
  const labelFor = (url: string) => {
    if (url === "/privacy") return "Toolwright — How privacy works";
    if (url === SITE.repo) return "Toolwright — GitHub repository (MIT license)";
    return url.replace(/^https:\/\//, "");
  };
  for (const c of data.claims) {
    if (!seen.has(c.sourceUrl)) {
      seen.set(c.sourceUrl, { url: c.sourceUrl, label: labelFor(c.sourceUrl), checked: c.checked, basis: c.basis });
    }
  }
  for (const comp of data.competitors) {
    if (!seen.has(comp.strengths.sourceUrl)) {
      seen.set(comp.strengths.sourceUrl, {
        url: comp.strengths.sourceUrl,
        label: labelFor(comp.strengths.sourceUrl),
        checked: comp.strengths.checked,
        basis: "their-page",
      });
    }
  }
  return Array.from(seen.values());
}

/**
 * Validate comparison data for schema conformance, completeness, freshness, banned words and measured-file existence.
 * Returns an array of plain-English errors (empty means valid).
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
  }

  for (const claim of data.claims) {
    const label = `${claim.competitorId}/${claim.rowId}`;
    checkDate(label, claim.checked);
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
