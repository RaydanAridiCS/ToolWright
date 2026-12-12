# 021 New tool: PDF tables to CSV and Excel

Status: done (2026-12-12)

## Why

`docs/pdf-roadmap.md` ranks this as the next useful PDF addition: people need invoice lines, bank statements and report
tables in a spreadsheet. Statements and invoices are exactly the files people do not want to upload.

## What to build

1. **Tool** `pdf-to-excel` (check the keyword map for the best primary keyword; "pdf to excel" and "pdf to csv" are
   both candidates and one page can own one and mention the other).
2. **Detection.** Reuse the table detection that PDF to Word and PDF to Markdown already use on text positions (find
   it in `packages/core`), and improve it there so all three tools benefit.
3. **Review step before export.** Show each detected table on its page. The user can pick which tables to export,
   merge a table that continues on the next page, and fix column boundaries by dragging. This step is the quality bar:
   detection alone is never right for every file.
4. **Export.** CSV (one file per table, or a ZIP) and a single `.xlsx` workbook with one sheet per table. Do not add
   the npm `xlsx` package (the npm copy is frozen at a version with a known vulnerability, see `docs/roadmap.md`).
   An `.xlsx` file is a ZIP of XML: write a small, tested writer in `packages/core` and zip it with
   `packages/tools/src/shared/zip.ts`.
5. **Fidelity rules:** keep identifiers and long numbers as text (no scientific notation, no lost leading zeros), do
   not guess dates or currencies, and offer a decimal separator setting for CSV.
6. Scanned PDFs: say that tables in scans need OCR first and link to `ocr-pdf`. Do not attempt scanned tables here.

## Rules

- Detection and the `.xlsx` writer are pure functions in `packages/core` with unit tests on generated PDFs.
- The page says plainly that detection can be wrong and that the user should check the result against the PDF.
- Workshop Ledger design; the column editor must work with the keyboard.

## Done when

- A generated statement with a multi-page table exports to an `.xlsx` that opens in Excel, LibreOffice and Google
  Sheets with identifiers intact, checked by hand.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass; docs generators are run; `docs/pdf-roadmap.md` is
  updated.
