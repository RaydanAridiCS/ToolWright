# 004 Comparison framework and the `/compare` hub

Status: waiting on owner: approve the text

## Why

People search "ilovepdf alternative", "smallpdf vs adobe" and similar before they pick a tool, and Toolwright has no
page that answers them. Its true difference (the file never leaves the browser, no account, no watermark, no daily cap)
is easy to show in a table. Other browser toolboxes already do this with a small sourced table. This task builds the
data and the rules once, so tasks 005 and 006 only add content.

`docs/seo.md` says never to disparage a competitor by name. A comparison names competitors, so it needs stricter rules
than ordinary copy. Those rules are part of this task.

## What to build

1. **One data file**, `apps/web/src/content/comparisons.ts`, typed and validated with Zod. Shape:
   - `competitors`: `id`, `name` (plain text), `site`, `kind` (`pdf`, `image` or `convert`).
   - `rows`: `id`, `label` (for example "Where your file is processed", "Account needed", "Free limits", "Watermark on
     free results", "Works offline after loading", "Source code").
   - `claims`: one per competitor and row: `text`, `sourceUrl`, `checked` (ISO date), and `basis`, which is either
     `their-page` (a statement on the competitor's own FAQ, pricing or security page) or `measured` (a saved
     measurement from task 002 in `docs/research/upload-test/`).
   - Toolwright's own column comes from the same file, with `sourceUrl` pointing at `/privacy` or the repository.
2. **A test** in `apps/web/tests/` that fails when a claim has no source, no date, a date older than 6 months, a
   `measured` basis with no matching file in `docs/research/upload-test/`, or a word from a banned list (adjectives
   such as "slow", "unsafe", "bad", "worse", "risky", "spyware").
3. **The hub page** at `/compare` (`apps/web/src/app/compare/page.tsx`): an answer-first paragraph, one table of
   Toolwright against all competitors in the data file, a "How we checked" section with the date and a link to each
   source, a short FAQ, and links to the competitor pages (task 005). Use `pageMetadata()`, a BreadcrumbList, FAQPage
   markup, and an `opengraph-image.tsx` copied from `apps/web/src/app/requests/opengraph-image.tsx`.
4. **Wire it in:** sitemap (`apps/web/src/app/sitemap.ts`), footer (`apps/web/src/components/site-footer.tsx`),
   `apps/web/src/lib/llms.ts`, `PAGES` in `e2e/a11y.spec.ts`, and `scripts/gen-lastmod.mjs`.
5. **Write the rules** as a new section "Comparison pages" in `docs/seo.md`: facts only, each with a source and a date;
   say what the competitor does well where it is true (for example, more tools, desktop apps, e-signature workflows);
   say plainly that uploading is not proof of misuse; re-check every 6 months.

## Rules

- No competitor logos, screenshots of their product, or their brand colours. Names in plain text only.
- No adjectives about competitors and no guesses about what they do with files. If a fact cannot be sourced, leave the
  cell as "Not stated on their site (checked <date>)".
- Start the data file with at most two competitors to prove the page; task 005 fills the rest.
- Table design follows `docs/design-language.md` (Workshop Ledger). No orange.

## Done when

- `/compare` is in the sitemap and passes `pnpm run lint`, `pnpm run typecheck`, `pnpm test` and the e2e SEO and axe
  specs in light and dark themes.
- The source-and-date test exists and fails when a claim is edited to remove its source.
- The owner has read every row and agreed to publish (the page names other companies, so this is his call).
