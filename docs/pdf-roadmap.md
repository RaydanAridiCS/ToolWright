# Useful PDF additions

Research checked on 25 November 2026. These are product recommendations, not measured keyword rankings or a traffic forecast.

Toolwright already covers merging, splitting, editing, compression, signatures, forms, redaction and many other page operations. The clearest remaining gaps help people reuse document content.

| Priority | Tool | Practical job | Quality bar |
| --- | --- | --- | --- |
| 1 | Image to Text / scanned PDF OCR | Recover copyable English and Arabic text from screenshots and scans. | Local processing, editable text, page order, readable errors and cancellation. This change implements this tool. |
| 2 | Searchable PDF | Make scans searchable and selectable while retaining the original page appearance. | Adds an invisible OCR layer to original pages, with existing-text detection and English/Arabic recognition. Implemented at `/tools/ocr-pdf`. |
| 3 | PDF to Word | Reuse a letter, report or contract as an editable DOCX. | Implemented at `/tools/pdf-to-word`: editable paragraphs, headings, simple tables, supported images, source page breaks and optional English/Arabic OCR. Reflows content; exact PDF layout is not promised. |
| 4 | PDF tables to CSV / Excel | Reuse invoice lines, statements and report tables in a spreadsheet. | Implemented at `/tools/pdf-to-excel`: detects aligned tables across pages, lets users select tables, merge multi-page continuations, adjust column boundaries with pointer or keyboard, and exports CSV (configurable decimal separator) or pure OpenXML `.xlsx` while keeping identifiers, leading zeros, dates and currencies intact. Scanned PDFs link to `/tools/ocr-pdf`. |

Evidence and limits:

- [Adobe's PDF to Word converter](https://www.adobe.com/acrobat/online/pdf-to-word.html) reports over 41 million uploaded files over an 18–24 month period. This is a vendor-reported demand signal, not an independently audited market estimate or a forecast for this project.
- [Microsoft's explanation of PDF conversion](https://support.microsoft.com/en-us/word/opening-pdfs-in-word?ad=us&rs=en-us&ui=en-us) says conversion works best for mostly text documents. PDF positions do not necessarily encode paragraphs, tables or columns; reconstructing editable structure is the hard part. Build a representative conversion corpus before promising layout fidelity.
- [iLovePDF's OCR tool](https://www.ilovepdf.com/ocr-pdf) explicitly serves the searchable and selectable scan workflow. That is a separate output from a plain-text extractor.
- [Adobe's PDF to Excel converter](https://www.adobe.com/acrobat/online/pdf-to-excel.html) serves spreadsheet reuse. This supports the use case; it does not establish Toolwright-specific demand.

Avoid adding more overlapping page-operation tools simply to increase the catalogue count. Defer PDF-to-PowerPoint, PDF/A conformance and generic repair until there are concrete user requests and a reliable conversion or validation engine.
