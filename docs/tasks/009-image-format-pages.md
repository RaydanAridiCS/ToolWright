# 009 Image format pages: JPG to PNG, WebP to JPG and the other common pairs

Status: done (2026-12-11)

## Why

"webp to jpg", "png to jpg" and "jpg to png" are among the most typed conversion searches. Toolwright has one Image
Converter page for all of them, so it can only match one query well. A page per pair, with the converter already set to
that pair and facts specific to it, answers each search properly.

## What to build

1. First read `packages/tools/src/tools/image-converter/Tool.tsx` and list which formats it really reads and writes.
   Only build pages for pairs it supports.
2. A route for pair pages, for example `/convert/[pair]` (`apps/web/src/app/convert/[pair]/page.tsx`), static, with
   `dynamicParams = false`. Start with: `jpg-to-png`, `png-to-jpg`, `webp-to-jpg`, `webp-to-png`, `jpg-to-webp`,
   `png-to-webp`. Do not create a pair that another tool already owns (`svg-to-png`, PDF to JPG and JPG to PDF have
   their own tools).
3. A content file for the pairs with, per pair: title, description, answer, three steps, and a FAQ about that pair
   only (for example what happens to transparency going PNG to JPG, whether quality is lost, when the file gets
   bigger, animated WebP).
4. Each page renders the existing Image Converter with the input and output formats preset. Add a small prop or
   initial-state option to the converter rather than a second tool.
5. Extend the uniqueness tests so pair pages cannot share a primary keyword with each other or with a tool
   (`packages/tools/tests/keyword-map.test.ts`), and add the pairs to `packages/tools/src/seo/keyword-map.ts`.
6. Wire into the sitemap, `llms.txt`, the Image Converter page ("Popular conversions" links), the `image` category
   page, and `PAGES` in `e2e/a11y.spec.ts`.

## Rules

- Each page must have content that is true only for its pair. If two pages would say the same thing, drop one. These
  must not be doorway pages.
- Canonical is the pair page itself; the Image Converter keeps its own canonical and its own primary keyword.
- Same markup as a tool page (WebApplication, BreadcrumbList, FAQPage, HowTo) and its own social card.

## Done when

- Six pair pages are live in the sitemap, each opening the converter with the right formats selected (e2e test).
- Uniqueness tests pass; lint, typecheck, unit tests, e2e SEO and axe specs pass.
