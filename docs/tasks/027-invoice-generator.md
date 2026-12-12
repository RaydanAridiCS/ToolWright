# 027 New tool: invoice generator

Status: done (2026-12-12)

## Why

"invoice generator" has large, steady search demand from freelancers and small businesses, and the popular ones ask
for an account or keep the client list on their servers. An invoice holds names, addresses, prices and bank details:
data that should stay on the device. The site already builds PDFs with pdf-lib.

## What to build

1. **Tool** `invoice-generator` in the `generators` category. A form on one side, a live preview of the page on the
   other.
2. **Fields:** seller and buyer (name, address, tax number as free text), invoice number, issue and due dates, line
   items (description, quantity, unit price, tax rate), discount, notes, payment details, currency (symbol and
   position as plain formatting, with no exchange rates), and an optional logo image.
3. **Maths** in `packages/core` as pure functions with unit tests: line totals, discount, tax per rate, grand total,
   rounding done once and consistently. Use integer minor units, not floating-point sums.
4. **Output:** a PDF made with pdf-lib, with selectable text, document metadata, and the page size choice (A4,
   Letter). Hand-off to the other PDF tools through `packages/tools/src/shared/pdf-handoff.ts`.
5. **Saving:** the draft can be kept in the browser's local storage only when the user turns that on, with a clear
   "Delete saved data" button. Export and import the invoice as a JSON file so nothing depends on browser storage.
   Update `/privacy` (`apps/web/src/app/privacy/page.tsx`) to list this storage.
6. `meta.ts` with `shareable={false}` behaviour (invoice data must not go into the URL), keyword map entry, and links
   to and from `pdf-watermark`, `sign-pdf` and `protect-pdf`.

## Rules

- Honest copy: this makes a document. It does not give tax or legal advice and does not know any country's invoice
  rules; the user is responsible for what the invoice must contain.
- Text the PDF fonts cannot set (see task 031) gets a clear message before download, not a file with missing letters.
- Nothing leaves the browser. No "send by email" feature.
- Workshop Ledger design; the form is fully usable by keyboard and labelled for screen readers.

## Done when

- Totals match hand-checked cases, including mixed tax rates and a discount (unit tests).
- An invoice exports to PDF, round-trips through JSON export and import, and saved data is removed by the delete
  button (e2e).
- Lint, typecheck, unit tests and e2e (privacy, axe) pass; docs generators are run.
