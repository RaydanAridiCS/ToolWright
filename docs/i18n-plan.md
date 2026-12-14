# Languages: decision and an Arabic pilot plan

Plan for task 017, written on 2026-12-14. It proposes; the owner decides. No translated page, route or i18n code
exists yet. Numbers marked "measured" were taken from this repository or the named pages on that date; numbers marked
"estimate" were not measured.

## Recommendation

**Wait for a named signal, then run an Arabic pilot of 20 tools.** Do not translate before the English pages are
indexed.

- The signal: Google Search Console is verified (task 015, part A) and two monthly "Pages" exports in a row show at
  least two thirds of the sitemap's English URLs as indexed. The threshold is a proposal, not a measured benchmark.
  Task 017 records that on 2026-12-06 about a third were indexed (55 of 175, from task 015); that figure comes from
  the owner's check, not from this plan.
- A second condition: the owner has time to review 15,000 to 17,000 Arabic words (an estimate, section 8) before the
  pilot ships.

The alternative is not to translate at all and spend the same effort on English pages and new tools. The owner picks
one of the two; `docs/roadmap.md` is updated after that decision (it still says translation is deliberately not
started).

## 1. Whether and when

Why wait:

- Translated pages add URLs. If search engines index a third of the English pages, more URLs of the same kind may
  dilute crawling rather than add traffic. This is a judgement, not a measurement.
- The English copy still changes weekly (tasks 007, 008, 031 changed FAQs this month). Each change would need a
  matching Arabic change and a second review.
- Task 015 will replace keyword estimates with real queries; the pilot list should come from those queries, not from
  the estimated tiers used below.

What would say it is time: the signal above, plus Search Console showing impressions from Arabic-speaking countries
on the English pages (which would show demand without guessing). Neither has been measured yet.

## 2. An Arabic pilot of 20 tools

Why Arabic first:

- The owner reads Arabic and can review every page (rule 6).
- The site already ships Arabic data: OCR in Image to Text, Searchable PDF and PDF to Word; Arabic text in Watermark,
  Edit PDF, Fill PDF Form and Markdown to PDF (task 031); IBM Plex Sans Arabic is already self-hosted for PDFs.
- The task's premise that "few tool sites serve it well" does not match what was found: the four large tool sites
  checked all publish Arabic pages (table below). The pilot would compete with them in Arabic as it does in English.

Facts about other sites, read with a GET request on 2026-12-14 (language links counted in each home page's HTML):

| Site | Language paths linked from the home page | Arabic home page | `<html>` of the Arabic page |
| --- | --- | --- | --- |
| [iLovePDF](https://www.ilovepdf.com/ar) | 25, besides English | `/ar` | `lang="ar" dir="rtl"` |
| [iLoveIMG](https://www.iloveimg.com/ar) | 25, besides English | `/ar` | `lang="ar" dir="rtl"` |
| [Smallpdf](https://smallpdf.com/ar) | 23, besides English | `/ar` | `lang="ar"` (no `dir` attribute) |
| [PDF24 Tools](https://tools.pdf24.org/ar/) | 43, English included | `/ar/` | `lang="ar" dir="rtl"` |

None of the four home pages carried `hreflang` link tags in the HTML that was returned; whether they send them in
HTTP headers or sitemaps was not checked. Search volumes for Arabic queries were not measured and are not claimed.

Which 20 tools: until task 015 brings real queries, the 20 below are the tools marked `popular` whose keyword-map
tier is "very-high" (an estimate, see `packages/tools/src/seo/keyword-map.ts`), in alphabetical order: Compress PDF,
Date Calculator, Edit PDF, HEIC to JPG, Image Compressor, Image Converter, Image Resizer, Images to PDF, JSON
Formatter, JWT Decoder, Loan Calculator, Merge PDF, Password Generator, Percentage Calculator, QR Code Generator,
Regex Tester, Salary Converter, Sign PDF, Split PDF and Text Diff. 48 tools have that tier, so the list should be
re-picked from real queries. Tools whose output is English text (Regex Tester, JSON Formatter, JWT Decoder) may matter
less to Arabic readers; this is a guess for the owner to weigh.

## 3. Routing and markup

- **Paths:** `/ar/` for the home page, `/ar/tools/<slug>` for tools and `/ar/category/<id>` for the categories of
  pilot tools. Slugs stay English, so a tool has one slug in every language and no redirects are needed.
- **`hreflang`:** each translated page and its English page list each other (`en`, `ar`) and `x-default` pointing to
  English, in the page head through `alternates.languages` in `pageMetadata` (`apps/web/src/lib/seo.ts`). English
  pages without an Arabic version list nothing.
- **Canonical:** each language is canonical to itself (`/ar/tools/merge-pdf` to itself, not to the English page).
  Pointing it to English would tell search engines not to index the Arabic page.
- **`<html lang dir>`:** the root layout hard-codes `lang="en"` (`apps/web/src/app/layout.tsx`). Arabic pages need
  `lang="ar" dir="rtl"` in the server HTML, which in the App Router means a second root layout through route groups
  (`app/(en)/layout.tsx` and `app/(ar)/ar/layout.tsx`) or a `[lang]` segment. Route groups keep every English URL
  unchanged; that is the proposed option.
- **Sitemap:** `sitemap.ts` adds the Arabic URLs with their own `lastmod` and `alternates.languages`. `llms.txt` stays
  English.
- **Open Graph:** `locale: "ar_AR"` on Arabic pages (today `en_US` is fixed in `seo.ts`), and Arabic text in the
  social card, which needs the Arabic font in `og-card.tsx`.
- **Translated copy without doubling every `meta.ts`:** `meta.ts` stays the English source and keeps everything that
  is not words (slug, icon, category, related, keywords for search). A new folder `packages/tools/src/i18n/ar/` holds
  one file per pilot tool with only the text fields of `ToolMeta` (`name`, `tagline`, `description`, `seoTitle`,
  `seoDescription`, `answer`, `howTo`, `faq`, `goodToKnow`, `uses`, `nextStep.text`), the Arabic `primaryKeyword`,
  and `reviewedBy` and `reviewedOn`. A Zod schema checks each file at build time. `getTool(slug, "ar")` merges it over
  the English meta; a tool without a file has no Arabic page (no English fallback under `/ar/`).

## 4. Right to left

- **Layout.** Measured: the source uses physical direction classes 280 times (`ml-`/`mr-`/`pl-`/`pr-` 53,
  `left-`/`right-` with a number 29, `text-left`/`text-right` 71, `border-l`/`border-r`/`rounded-l`/`rounded-r` 72,
  their side-specific forms 55) and logical ones (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`) 0 times
  in `packages/ui/src`, `packages/tools/src` and `apps/web/src`. Every one would be changed to its logical form
  (Tailwind has them all). That change is invisible in English and can be done and tested before any translation.
- **Workshop Ledger parts.** The numbered ledger rows, the ruler, hard shadows (which side the offset falls on) and
  arrow or chevron icons need a right-to-left check each; arrows that mean "next" are mirrored, icons of objects are
  not. `docs/design-system.md` gets a right-to-left section.
- **Fonts.** The site fonts are the Latin subsets of Bricolage Grotesque, Instrument Sans and Geist Mono
  (`apps/web/src/app/layout.tsx`); none has Arabic letters. IBM Plex Sans Arabic (SIL OFL 1.1) is already copied to
  `/fonts/ibm-plex-sans-arabic/` for PDFs and could serve as the Arabic body font through `next/font/local`, loaded
  only on Arabic pages. A display face for Arabic headings is a design decision for the owner. Self-hosted only, as
  now.
- **Tokens and contrast.** Colours do not change with direction. The existing axe runs in light and dark themes are
  repeated on the Arabic pages; Arabic text at small sizes needs the contrast check on the real font.
- **Mixed text.** File names, code, numbers and URLs inside Arabic sentences need `dir="auto"` or `<bdi>` where they
  are user-supplied, so a Latin file name does not flip the order of the sentence around it.

## 5. What gets translated

A page counts as translated only when everything a visitor reads is Arabic:

- the page copy from `meta.ts` (section 3), the category text in `packages/tools/src/seo/category-content.ts` for the
  pilot categories, and the site header, footer, search and 404 page;
- the tool interface: labels, buttons, hints, results and empty states in each `Tool.tsx` and the shared components
  it uses (`packages/tools/src/shared`, `packages/ui`);
- error messages. Many come from `packages/core` (measured: 157 `new PdfError(` calls in `packages/core/src`), so
  they need message keys or a translation table at the tool boundary;
- numbers and dates follow the locale where they are shown to a person. Measured in Node 24 (ICU 78.3):
  `Intl.NumberFormat("ar")` prints 123 with Western digits, `"ar-EG"` or `"ar-u-nu-arab"` prints ١٢٣. Browsers may
  differ; which digits to use is an owner decision.

Today the interface strings are written inline in English in each component. Extracting them into message files is
the largest part of the work and applies to English too.

Guides (`apps/web/src/content/guides.ts`) and comparison pages are out of the pilot.

## 6. Who translates and who checks

- A named reviewer who reads Arabic signs off every page before it ships; the owner is the first reviewer. Each
  translation file records `reviewedBy` and `reviewedOn`, and a test refuses to build an Arabic page without them.
- No unreviewed machine translation. A machine draft is allowed only as a draft that the reviewer rewrites and signs.
- Facts stay true in Arabic: the same rules as `AGENTS.md` (no invented numbers, limits stated plainly). A reviewer
  checks the steps and FAQ answers against the tool, as for English copy.

## 7. Tests

- **Missing keys:** every Arabic tool file has every text field its English meta has, and every interface message
  key used by a pilot tool exists in the Arabic message file.
- **Length bands per language:** `seoTitle`, `seoDescription` and `answer` get Arabic bands in
  `packages/tools/tests/seo.test.ts`. The English bands are in characters; the Arabic bands need to be set from how
  search results cut Arabic titles, which has not been measured.
- **Uniqueness:** Arabic titles and descriptions unique across Arabic pages, as for English.
- **Markup:** each Arabic page has `lang="ar" dir="rtl"`, a self canonical, `hreflang` pairs both ways and
  `x-default`; each sitemap entry has its alternates.
- **axe** in light and dark themes on the Arabic home page and one tool page per category, and the existing visual
  checks in right to left.
- **Privacy:** `e2e/privacy.spec.ts` unchanged, and run on the Arabic pages too (the Arabic font must come from this
  site).
- **Review gate:** the `reviewedBy` / `reviewedOn` check above.

## 8. Cost

Measured from the repository on 2026-12-14 unless marked otherwise:

| Item | Amount |
| --- | --- |
| Tools in the site | 164 (48 marked `popular`) |
| Page copy of the 20 pilot tools (`meta.ts` text fields) | 9,814 words |
| Interface words in those 20 `Tool.tsx` files | about 2,470 (a rough count of JSX text and quoted strings) |
| Interface words in the 15 shared tool components | about 650 (same method; several image tools use only these) |
| Site chrome: `apps/web/src/app` and `apps/web/src/components` | about 2,480 and 820 words (same method) |
| Category FAQ and text, all categories (`category-content.ts`) | about 2,170 words |
| Error messages in `packages/core/src` | 157 `PdfError` calls, plus other tools' errors (not counted) |
| New files for the pilot | estimate: 20 tool copy files, 1 or 2 message files, 2 layouts, about 40 component files changed for message keys |
| Total to translate and review | estimate: 15,000 to 17,000 words |
| Build | measured: `pnpm --filter @toolwright/web build` took 27 s with a warm cache and generated 432 static pages (3.7 s for page generation) |
| Build after the pilot | estimate: about 30 more pages, a few seconds more; not measured |

The word counts by regular expression miss some strings and count some that are not shown; they are for scale, not
for a quote.

## Decision needed from the owner

1. Wait for the signal and then run the Arabic pilot (recommended), or do not translate.
2. If the pilot goes ahead later: who reviews besides the owner, Arabic-Indic or Western digits, and the Arabic
   display font.
