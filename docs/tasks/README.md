# Tasks

Work items for maintainers and agents. Take the first `todo` task unless a note below says otherwise.

| ID | Group | Task | Owner | Status |
| --- | --- | --- | --- | --- |
| 001 | Platform | [Request board: create the database tables on the live site](001-request-board-migrations.md) | agent (part A), owner (part B) | part A done, part B waiting on owner |
| 002 | SEO | [Research page: which online PDF and image tools upload your file?](002-upload-test-research-page.md) | agent, owner approves publishing | waiting on owner: approve the results table (2026-12-14) |
| 003 | SEO | [SEO hygiene: markup on the static pages, sitemap date, stale numbers](003-seo-hygiene.md) | agent | done (2026-12-11) |
| 004 | SEO | [Comparison framework and the `/compare` hub](004-comparison-framework-and-hub.md) | agent, owner approves publishing | waiting on owner: approve the text |
| 005 | SEO | [Competitor pages: iLovePDF, Smallpdf, Adobe Acrobat online, PDF24 and TinyPNG](005-competitor-pages.md) | agent, owner approves publishing | waiting on owner: approve the text (2026-12-13) |
| 006 | SEO | [Compact comparison block on PDF and image tool pages](006-comparison-block-on-tool-pages.md) | agent | waiting on owner: approve the text (2026-12-13) |
| 007 | SEO | [Thin tool pages: more real questions, missing next steps](007-thin-tool-pages.md) | agent | done (2026-12-11) |
| 008 | SEO | [Popular tool pages: "Good to know", common uses and a visible updated date](008-popular-tool-depth.md) | agent | done (2026-12-13) |
| 009 | SEO | [Image format pages: JPG to PNG, WebP to JPG and the other common pairs](009-image-format-pages.md) | agent | done (2026-12-11) |
| 010 | SEO | [Four guides for PDF and image jobs](010-guides-pdf-and-image.md) | agent | done (2026-12-11) |
| 011 | SEO | [Four guides for developer tools](011-guides-developer.md) | agent | done (2026-12-11) |
| 012 | SEO | [A `/changelog` page and a feed](012-changelog-page-and-feed.md) | agent | done (2026-12-11) |
| 013 | SEO | [Category pages: FAQ, guides and a "most used" row](013-category-page-depth.md) | agent | done (2026-12-11) |
| 014 | SEO | [Request board: put the ideas in the server HTML](014-request-board-server-html.md) | agent | todo |
| 015 | SEO | [Search engines loop: verify, find what is not indexed, fix it, rewrite weak titles](015-search-engines-loop.md) | owner + agent | todo |
| 016 | SEO | [Listings kit: ready-to-paste entries for directories and lists](016-listings-kit.md) | agent drafts, owner submits | todo |
| 017 | SEO | [Languages: decide, and plan an Arabic pilot](017-languages-decision-and-arabic-pilot-plan.md) | agent plans, owner decides | waiting on owner: decide on languages (plan written 2026-12-14) |
| 018 | Quality | [CI quality gates: size budgets, coverage floor, visual checks](018-ci-quality-gates.md) | agent | done (2026-12-13), CI wiring not verified |
| 019 | New tool | [HEIC to JPG](019-heic-to-jpg.md) | agent, owner decides on the decoder licence | waiting on owner: manual iPhone HEIC check on Safari, Firefox and Chrome |
| 020 | New tool | [Word to PDF](020-word-to-pdf.md) | agent | done (2026-12-12) |
| 021 | New tool | [PDF tables to CSV and Excel](021-pdf-tables-to-csv-and-excel.md) | agent | done (2026-12-12) |
| 022 | New tool | [Image background remover (research first)](022-background-remover.md) | agent researches, owner decides | waiting on owner: choose a model (or none) (research done 2026-12-14) |
| 023 | New tool | [Video to GIF](023-video-to-gif.md) | agent | waiting on owner: hand check in Firefox and Safari |
| 024 | New tool | [Add text and a watermark to images](024-add-text-and-watermark-to-images.md) | agent | done (2026-12-12) |
| 025 | New tool | [Zip files and Unzip files](025-zip-and-unzip.md) | agent | done (2026-12-12) |
| 026 | New tool | [QR code scanner from an image](026-qr-code-scanner.md) | agent | done (2026-12-12) |
| 027 | New tool | [Invoice generator](027-invoice-generator.md) | agent | done (2026-12-12) |
| 028 | New tool | [Encrypt and decrypt a file or text with a password](028-encrypt-and-decrypt-files.md) | agent, needs an outside reader | waiting on owner: outside cryptography review before release |
| 029 | New tool | [HTML, CSS and JavaScript formatters and minifiers](029-html-css-js-formatters.md) | agent | done (2026-12-12) |
| 030 | Tools | [Compress PDF to a target size](030-compress-pdf-to-target-size.md) | agent | done (2026-12-12) |
| 031 | Tools | [Arabic and Hebrew text in the PDF tools](031-arabic-and-hebrew-text-in-pdf-tools.md) | agent, owner checks the Arabic | waiting on owner: check the Arabic output by hand (all 4 tools built, 2026-12-14) |
| 032 | Tools | [Accuracy sweep: copy and docs that no longer match the code](032-accuracy-sweep.md) | agent | done (2026-12-11) |
| 033 | Tools | [Batch mode for Image Compressor, Image Converter and Image Resizer](033-batch-mode-for-image-tools.md) | agent | dropped (already built) |
| 034 | Tools | [Roadmap leftovers: JSON to TOML and three barcode types](034-roadmap-leftovers.md) | agent | done (2026-12-12) |
| 035 | Tools | [Send an image result to the next image tool](035-image-handoff.md) | agent | done (2026-12-12) |
| 036 | Security | [Security headers and edge settings](036-security-headers-and-edge.md) | agent, owner confirms the edge settings | waiting on owner: confirm CDN edge settings checklist |
| 037 | Security | [Content security policy: try to drop `'unsafe-inline'` from scripts](037-csp-without-unsafe-inline.md) | agent | done (2026-12-14), unsafe-inline kept (see docs/security/csp.md) |
| 038 | Security | [Request board API: stricter requests and real limits](038-request-board-api-hardening.md) | agent, owner sets the edge rule | waiting on owner: create CDN edge rate-limit rule |
| 039 | Security | [Request board moderation: a maintainer command, no new public route](039-request-board-moderation-cli.md) | agent builds, owner runs it | waiting on owner: run list on the live board after 001 part B (2026-12-14) |
| 040 | Security | [Supply chain: updates, audits and pinned actions](040-supply-chain.md) | agent | done (2026-12-11) |
| 041 | Security | [Hostile files: limits, timeouts and safer SVG output](041-hostile-files.md) | agent | done (2026-12-12) |
| 042 | Security | [Review the tools that make security promises, and write the threat model](042-security-review-and-threat-model.md) | agent | done (2026-12-13), outside reader needed for the crypto |
| 043 | Tools | [Extract PDF Images: show a note when unsupported images are skipped](043-extract-pdf-images-skipped-note.md) | agent | done (2026-12-11) |

## Recommended order

Tasks 003 to 042 were written together on 2026-12-11 and are numbered by group, not by priority. Take them in this
order unless the owner says otherwise:

1. **Quick and accurate:** 032, 003, 007.
2. **Comparison pages:** 002, then 004, 005, 006 (005 uses the measurements from 002).
3. **Indexing:** 015 (the owner's part comes first).
4. **Security basics:** 036, 038, 040.
5. **Most-searched tool gaps:** 019, 030, 033.
6. **Then the rest**, in number order within each group.

Dependencies: 005 and 006 need 004; 014 and 039 need 001 part B; 020 and 027 are limited to the scripts the PDF fonts
cover until 031 is done; 035 is better after 033; guide 3 in 010 should not claim more than 042 has verified.

Tasks 022 and 017 stop for an owner decision before any build work. Tasks 004, 005 and 016 name other companies, so
the owner approves the text before it is published.
