# Design system

The *how* of the "Workshop Ledger" look: tokens, type, shape, components, motion and the rules that keep it consistent. For the concept and reasoning read [design-language.md](design-language.md) first.

![A tool page: breadcrumb, display title, and the plate with caption strip, crop marks and live status line](images/tool-json.png)

All tokens live in `apps/web/src/app/globals.css`. Components live in `packages/ui/src` (generic) and `apps/web/src/components` (site-specific). **Always use tokens and components; never raw hex values or gradients.**

## Color tokens

Defined as CSS variables on `:root` (light "paper") and `.dark` (dark "ink"), exposed to Tailwind (`bg-card`, `text-muted-foreground`, `border-border`, `bg-marker`…).

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | `#F4F0E6` | `#12110D` | Page (paper) |
| `foreground` | `#1B1A15` | `#EFEADB` | Text and strong rules (ink) |
| `card` | `#FBF9F3` | `#1B1A15` | Sheets: panels, inputs, plates |
| `muted` | `#EAE5D8` | `#26241D` | Wells, table heads, hover fills |
| `muted-foreground` | `#5B574A` | `#A8A28F` | Secondary text, label plates |
| `border` | `#CFC8B4` | `#38352C` | Hairline rules |
| `primary` | `#0B6B55` | `#46C9A3` | Actions, links, focus (patina green) |
| `primary-foreground` | `#FBF9F3` | `#12110D` | Text on primary |
| `secondary` / `secondary-foreground` | `#E3DDCB` / `#1B1A15` | `#2C2A22` / `#EFEADB` | Quiet buttons |
| `accent` | `#0B6B55` | `#46C9A3` | Alias of primary (kept for compatibility) |
| `marker` / `marker-foreground` | `#D8EC4E` / `#1B1A15` | `#D8EC4E` / `#1B1A15` | Highlighter; **text on it is always ink** |
| `ring` | `#0B6B55` | `#46C9A3` | Focus outline |
| `success` | `#236B2B` | `#7FD48A` | Status |
| `warning` | `#6F5700` | `#E3C34A` | Status |
| `danger` | `#A8261D` | `#F0847B` | Status |
| `ink` (`--shadow-ink`) | `#1B1A15` | `#4A463A` | Hard shadow color |

### Contrast (verified by `apps/web/tests/tokens.test.ts`)

Every text pair below is tested at ≥ 4.5:1 in **both** themes; ink-on-marker at ≥ 7:1; form-control borders and the focus ring at ≥ 3:1.

| Pair | Light | Dark |
| --- | --- | --- |
| foreground / background | 15.3:1 | 15.7:1 |
| muted-foreground / background | 6.4:1 | 7.4:1 |
| primary / background | 5.7:1 | 9.1:1 |
| primary-foreground / primary | 5.7:1 | 9.1:1 |
| marker-foreground / marker | 13.3:1 | 13.3:1 |
| warning / background | 6.1:1 | 11.0:1 |
| danger / background | 6.2:1 | 7.5:1 |

### Rules

- **No gradients, no glows, no blur.** Anywhere. (Enforced by `design-rules.test.ts`.)
- **No purple, indigo, violet, pink or orange**, in tokens, classes or hex literals in source. (Enforced.)
- **Marker = background behind ink text.** Use `bg-marker text-marker-foreground`. Never lime text, never lime on light text.
- **Status colors are for status.** Use them via `Alert` and `Badge`.
- **Dark theme**: same structure, warm near-black. Shadows become a lighter ledge so the press affordance stays visible. The marker and the mark's underline stay lime.

## Typography

| Class / token | Face | Used for |
| --- | --- | --- |
| `font-display` (`--font-display`) | Bricolage Grotesque (variable, wght 200–800, optical sizing) | Headlines, ledger names, numerals, panel titles |
| `font-sans` (`--font-body`) | Instrument Sans (variable, wght 400–700) | Body and UI |
| `font-mono` (`--font-mono`) | Geist Mono (variable) | Data, results, code, `label-plate` |

`h1`, `h2`, `h3` use the display face by default with `letter-spacing: -0.022em`, `word-spacing: 0.04em` and `text-wrap: balance`.

| Role | Size |
| --- | --- |
| Home headline | `clamp(2.9rem, 8.2vw, 7rem)`, weight 800, leading 0.9, tracking −0.03em |
| Page H1 (tool, catalogue, category, prose) | `clamp(2.4rem, 5.6vw, 4.6rem)` and similar, weight 800 |
| Section H2 | `text-4xl sm:text-5xl`, weight 800 |
| Ledger name | 24–28px display, weight 700 |
| Body | 15.5px base (`text-[16.5px]` in long-form), leading 1.55 |
| Form label | 13px, weight 600, sentence case |
| `label-plate` | 11px mono, uppercase, +0.08em, muted |

Fonts are loaded with `next/font/local` from the `@fontsource-variable/*` and `geist` woff2 files in `app/layout.tsx` (same-origin, so the CSP `font-src 'self'` holds). Only Latin subsets ship; Geist Mono is `preload: false` because it is used for small text.

## Shape and elevation

- **Radius** is re-mapped in `@theme` so every existing `rounded-*` utility is sharp: `sm 2px`, `md/lg 3px`, `xl/2xl 4px`, `3xl 6px`. `rounded-full` is for true circles only (ticket notches).
- **Rules, not boxes**: surfaces are separated by 1px hairlines (`border-border`) and strong ink rules (`border-foreground`).
- **Elevation**: `shadow-sm`/`xs`/`2xs` are `none`; `shadow-md` is `3px 3px 0 0 var(--shadow-ink)`, `lg` 4px, `xl` 6px, `2xl` 8px. A hard shadow means "you can press this" (primary buttons, `ResultSlab`, the ticket).
- **Paper grain**: `body::before` draws a tiny inline-SVG noise at 5% (light) / 3.5% (dark) opacity, fixed, non-interactive.

## Components

### `packages/ui` (generic)

| Component | Notes |
| --- | --- |
| `Button`, `buttonClasses()` | Variants `primary` (green, ink border, hard shadow at `md`/`lg`, presses flat), `secondary`, `outline` (marker on hover), `ghost` (marker on hover), `danger`. Sizes `sm` `md` `lg` `icon`. Icon-only buttons **must** have `aria-label`. |
| `Field` + `Input` / `Textarea` / `Select` | `Field` wires the label to the control. Controls have a visible `border-foreground/55` border (≥ 3:1). Use `mono` for data. |
| `Toggle` | A native checkbox with `role="switch"`: square track, square thumb, green when on. |
| `SegmentedControl` | Radio group as ledger tabs; the active choice is `bg-marker`. 2–4 mutually exclusive modes. |
| `Badge` | Square mono outline stamp: `neutral`, `primary`, `success`, `danger`. Never a filled pill. |
| `Alert` | Ruled note with a colored left bar. Errors use `role="alert"`. |
| `BigFileWarning` | Asks before a big file is read into memory: an `Alert` with "Continue anyway" and "Choose another file". The text and the sizes come from `checkOpenSize`, `checkOpenMemory` or `checkBatchCount` in `packages/core/src/file-limits.ts`. Render it through `BigFileQuestion` (`packages/tools/src/shared/big-file.tsx`) under the drop zone. |
| `Panel` | Section with a display-font title and an actions row. |
| `Stat` / `StatGrid` | Ledger cells that share borders; mono label above, display numerals below. |
| `LiveRegion` | A sentence that a screen reader announces once, as a whole, when it appears and when it changes. After an action it is visible at once, and enters the live region 150 ms later, because a region that arrives together with its text is often missed. `ResultSlab` and `Alert` use it. |
| `ResultSlab` | The headline answer of a calculator: raised slip, large display numerals. `size="md"` for sentences. Pass `valueTestId` for tests. |
| `Plate` + `StatusLine` | The tool frame: ruled caption strip, content, crop marks, footer strip. |
| `ScrollArea` | Scrollable, keyboard-focusable, labelled region (required for any scrolling box). |
| `Kbd` | Keycap with a 1px hard shadow. |
| `CopyButton`, `DownloadButton`, `FileDropzone`, `FileListItem` | Standard actions. The drop zone is a real `<input type="file">` with registration brackets in the corners; dragging fills it with the marker. |
| `TransformTool` | Input → options → output tool. A text over 1 million characters is not put into the boxes: with `background` the work runs in a worker and both boxes become a `LongTextView`. |
| `LongTextView` | A read-only text box for a result of any length. Over 1 million characters it shows the first 100,000 and one muted line below says so: "The first 100,000 of 2,400,000 characters are shown. Copy and Download use all of it." |
| `Textarea` | With `dir="auto"` and a `value` it works out the direction itself, because the browser's own `dir="auto"` stops Chromium for many seconds on a long text. |
| `DataTable` (`packages/tools/src/shared`) | A table for thousands of rows: only the rows on screen are in the page. Rows are 40px tall and one line high, so show a whole value in a panel below the table. The first cell names the row. |
| `useShareableState` | State mirrored into the URL hash; supports `exclude` for secrets. |

### `packages/tools/src/shared` (PDF tools)

| Piece | Notes |
| --- | --- |
| `usePdfSource` | Loads one PDF (`load`) or a batch (`loadMany`, `all`, `remove`); `source` is the first file. Picks up a handed-off file on mount. |
| `PdfDrop` / `PdfBatchDrop` / `PdfSourceList` | One-file drop zone; many-file drop zone ("Add more PDFs" once files are in); the batch as removable file rows. |
| `runOnAll` | Runs one job per file and returns one PDF or one ZIP (`BatchOutput`, spread into `DownloadResult`). |
| `ReportLink` + `ReportDialog` | "Report it": an underlined link in the text around it, never a floating button. It opens the problem report over the page: a native `<dialog>` with an ink border and a hard shadow, the whole text in an editable field, and one button for each way to send it. `ReportLink` is in `packages/ui`, the dialog in the site layout. The text comes from `packages/core/src/problem-report.ts`. |
| Delete and Undo (`YourData`) | Deleting one thing asks nothing: an "Undo" button takes the place of "Delete" in the same row and gets the focus. Only "Delete everything" asks, once, in a ruled box in the page with "Keep it" focused. Never a browser dialog. |
| `DownloadResult` + `ContinueWith` | The success slab (left success bar). PDF results add a dashed rule and "Continue with this file:" with four outline buttons and a "More tools…" select. Text results use `ContinueWithText`, the same row with two to four buttons. |
| `PdfLoadStatus` + `useLockedPdfs` | The load error, then a prompt for each password-protected file: a ruled box with a marker left bar, the file name, a `PasswordField`, "Open PDF" and "Skip this file"/"Cancel". `usePdfSource` includes the queue; Merge and Compress use `useLockedPdfs` directly. |
| `PasswordField` | `Field` + password `Input` + an outline icon button "Show …" with `aria-pressed`. |
| Edit PDF editor (`tools/edit-pdf`) | A `role="toolbar"` of icon buttons (`aria-pressed`, the active one `primary`), a fixed-height hint line so the page never moves when the tool changes, the page in a `bg-muted` frame with an SVG overlay (selection: dashed `--ring` outline and square handles in `--card`), and a side panel with the properties of the selected edit and the list of edits on the page (the selected row in `marker`). Tool messages go in the side panel, not above the page. |
| `SheetSidePreview` + `SheetPager` | A sheet of paper (`bg-white`, `border-foreground`, the sheet's aspect ratio) with page pictures placed and turned exactly where the PDF puts them, an optional thin border round each page, and a caption; below it, outline chevron buttons round a mono "Sheet 2 of 7". Used by N-up PDF and the Booklet Maker (front and back side by side). |
| `LongOcrNote`, `OcrStopButtons`, `StoppedNote` (`shared/ocr-ui.tsx`) | For tools that read scanned pages. Over 30 pages a note says before the run that it takes a while. During it "Cancel" throws everything away and, once a page is finished, "Stop and keep 12 pages" makes a result of what there is. The time left is worked out from the finished pages. A result that stops early says so above it. |
| `PdfPageSelector`, `PageThumb` / `useThumbnails` | Page grids with lazy PDF.js previews; selected-to-delete pages use the `danger` frame. |

### `packages/tools/src/shared` (text tools)

| Piece | Notes |
| --- | --- |
| `CurrencyField`, `useCurrency`, `Money` | The currency of a money calculator, in `packages/tools/src/shared/currency.tsx`. The choice is in the tool’s shared state and is remembered for the other calculators; a link keeps its own. It changes the symbol and the decimals only, and says so. `Money` prints an amount in large type that never breaks inside the number. |
| `TextSource` | A labelled text box with ghost buttons for Sample, Paste, Open file and Clear. Never touches the page address, so it suits private text. `fromClipboard` lets a tool read formatted text on paste, and `readFile` lets it take only part of a file. Problems (a refused clipboard, a file over the limit) appear in a warning note below it. |
| `TextWorkState` | Under a `TextSource` whose long text is worked on in the background: "Working on the whole text…", or the problem as an `Alert`. Results stay away until they belong to the text and the options on the page. |
| `MarkedText` | A read-only text with its findings marked in place, as plain text, never HTML. `strong` marks use the marker colour, `weak` ones a dashed line; a character nobody can see is shown as a bordered mono label ("ZWSP"). Previous and Next move a `--ring` outline from mark to mark inside the box, and a line with a marker left bar names the current one. A text over 30,000 characters is shown in a window around the current mark. `hiddenMark` turns a finding of the Hidden Character Finder into such a mark. |
| `LinkFindings` | Checked links as numbered rows: the domain that decides in display type, the whole address below it dimmed with the domain in bold, then the signs, with a marker bar for strong ones and a dashed bar for weak ones. Addresses are plain text and never a link. |

### `apps/web/src/components` (site-specific)

| Component | Notes |
| --- | --- |
| `Ledger` / `catalogueNumber()` | Numbered ruled rows; one stretched link per row, the favorite star above it; marker sweeps on hover/focus. Options: `glyphs`, `sequential`, `showCategory`, `compact`. |
| `ToolGlyph` | Drawn specimen for 12 featured tools; lucide fallback in the same frame. Decorative (`aria-hidden`). |
| `Ruler` | Decorative tick-mark divider with an optional scale label. |
| `ConvertPage` | The layout of every `/convert` page: breadcrumb, answer, the working tool in a `Plate`, steps, optional sections, questions and sibling pages. |
| `ConversionList` | Numbered ledger rows that link to conversion pages, each with one line about it. On `/convert`, Image Converter, Resize PDF and the Image and PDF drawers. |
| `NetworkLedger` + `useOutsideRequests()` | Live count of outside requests from Resource Timing; "…" until measured; red if non-zero. Announced to screen readers, except where it also counts the files of this site. |
| `home/HeroBench` | The real Merge PDF, Compress PDF, PDF Page Organizer, Images to PDF and Image Compressor tools, lazy-loaded into tabs on the home page (through `ToolLoader` with `track={false}`). |
| `home/ProofLog` | The page's real request log plus the "Try to make it leak" demo. |
| `home/Ticket` | "Tool N is yours to name" (N = tool count + 1): the request-board entry point; prefills `/requests?title=`. |
| `Logo` / `LogoMark` | Flat mark and wordmark, themed. |
| `SiteHeader`, `MobileMenu`, `SiteFooter`, `CommandPalette` | Chrome. Solid paper header with an ink rule; mobile menu is a full-screen numbered index; palette selection is marked with lime. The footer lists GitHub and the social profiles as labelled 40px icon links under the logo. |
| `ComparisonTable`, `ComparisonTally`, `ComparisonLegend` | Sourced comparison table and tally strip using `--success`, `--warning`, `--danger` and `--border` left accent bars paired with square mono status stamps and icons (never color alone). Wrapped in a keyboard-focusable scroll region. |
| Tool page "Good to know" and "Common uses" | Rendered inline in `app/tools/[slug]/page.tsx` between the steps and the FAQ, only when a tool defines `goodToKnow` or `uses`. "Good to know" is a ruled definition list: a `label-plate` caption in a fixed 8rem column, the fact in body text beside it (stacked on narrow screens). "Common uses" reuses the numbered ledger row (mono `01`, `02`…). No pill, badge or card. |
| Tool page "Updated" line | A `label-plate` line (sentence case) under the answer: `Updated <time>` from `lib/lastmod.ts`, the same date as the `dateModified` in the WebApplication markup and the sitemap `lastmod`. |
| `ComparisonBlock` | Compact server-rendered 3-row comparison block shown after the FAQ on PDF and image tool pages only (never other categories). |

### CSS utilities (`globals.css`)

| Class | Effect |
| --- | --- |
| `.marker` | Lime highlighter swipe behind a phrase (animated; ink text) |
| `.label-plate` | 11px mono uppercase caption |
| `.tap-area`, `.tap-tall` | An invisible area of at least 40px around a control that is drawn smaller: in both directions for one that stands alone, in height only for one with others beside it. Leave 8px between rows of 32px controls |
| `.ledger-row`, `.ledger-muted`, `.ledger-shift` | Row hover marker sweep; muted text darkens; name nudges right |
| `.rise` (with `--i`) | Staggered entrance |
| `.tick` | Digit tick animation |
| `.checker` | Transparency checkerboard (no gradient) for image previews |
| `.skeleton` | Pulsing block |
| `.prose-tw` | Long-form typography (68ch measure) |

## Motion

| Motion | Spec |
| --- | --- |
| Headline rise | 0.7s `cubic-bezier(.2,.8,.2,1)`, translateY(16px) → 0, 70ms stagger via `--i` |
| Marker swipe | 0.7s, scaleX 0 → 1 from the left, 0.45s delay, −1° rotation |
| Ledger hover | 0.22s marker sweep + 8px nudge |
| Button | 0.15s; lifts 1px with a larger shadow on hover, presses 3px flat on active |
| Meter | 0.35s digit tick on change |
| Reduced motion | All animation/transition durations collapse to ~0 |

## Accessibility rules

- **Label in name (WCAG 2.5.3)**: visible text is the accessible name; only icon-only controls get `aria-label`.
- **State is never color alone**: pair with an icon, text or the left bar.
- **Scrolling regions** use `ScrollArea`.
- **Focus**: `:focus-visible` is a 3px `--ring` outline, offset 2px; `forced-colors` uses `Highlight`.
- **Targets**: a control answers a tap over at least 40 × 40px, also where it is drawn smaller; the mobile menu rows are
  ≥ 64px. Small buttons are drawn 32px tall and icon buttons 36px (28 or 32px in some lists): the rest is an invisible
  area, `.tap-area` or `.tap-tall`. Sliders and colour boxes are 40px themselves. `e2e/tap-targets.spec.ts` measures the
  area that really answers on five pages in both themes. Exceptions: links that run along in a line of text; and icon
  buttons side by side in one row (move up, move down, remove), which are 40px tall but only as wide as drawn, because
  extra width would take taps from the neighbour.
- **Decoration** (crop marks, ruler, glyphs, brackets) is `aria-hidden`.
- **Live regions**: results use `LiveRegion` sparingly, around the sentence that matters and never around a panel with
  buttons or lists; errors use `role="alert"`. One fact has one live region on a page.
- **No `aria-label` on plain text** (`p`, `span`, `div` and `pre` without a role): it may be ignored. Use visible text, or an
  `sr-only` span beside an `aria-hidden` one.

## Enforcement

| Check | Where |
| --- | --- |
| No gradients / blur / glow / gradient text / oversize radius / padded pills / purple / orange / marketing filler; hero structure | `apps/web/tests/design-rules.test.ts` |
| Token contrast (AA) in both themes, warm paper, sharp radius, hard shadows | `apps/web/tests/tokens.test.ts` |
| No orange in tokens | `apps/web/tests/config.test.ts` |
| WCAG A/AA axe audit, 22 pages × light and dark | `e2e/a11y.spec.ts` |
| Computed styles on the home page contain no gradient/blur/backdrop-filter; no eyebrow chip | `e2e/home.spec.ts` |
| Visual snapshots (manual, per-OS baselines) | `e2e/visual.spec.ts` (`pnpm run e2e:visual`) |

Screenshots in the docs are generated by `pnpm run screenshots` (needs a running production server).
