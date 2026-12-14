# Upload test: which online PDF and image tools send your file to a server

The measurements behind `/guides/which-online-tools-upload-your-files` (task 002). Re-run every 6 months
(see `docs/seo.md`).

## What is here

- `fixtures/`: the generated test files. `upload-test-a.pdf` and `upload-test-b.pdf` are two-page PDFs with a
  generated picture on each page; `upload-test.jpg` is a generated 1600 by 1200 picture. They contain no personal data.
- `<site>-<job>.json`: one row of the results. It lists the bytes the browser sent to each host after the file was
  chosen, every POST, PUT and PATCH request after that moment (query strings removed), notes from the run and the text
  visible on the page at the end.
- `<site>-<job>.png`: the same numbers as an image, for readers who do not want to open JSON.
- `results.json`: a summary of every row.

The images deliberately show no screenshot of the other company's page: tracked files carry no other company's logos
or screenshots. The script saves plain screenshots to the git-ignored `test-results/upload-test-pages/` for the person
running the test.

## How it was measured

`node scripts/upload-test.mjs` (options: `--only <site,site>`, `--job <job>`, `--headed`).

1. Each row runs in a new Chromium profile with no cookies, no extensions and no account.
2. Every connection goes through a small local proxy that counts the bytes the browser sends to each host. It does not
   decrypt anything; it counts what passes through each encrypted tunnel, so it sees uploads however a page sends
   them (form, fetch, chunked or to a storage service on another domain). The counts include TLS overhead.
3. The script opens the page, declines cookies where it finds a button for that, notes the byte counts, chooses the
   test file (two files for merging), presses the page's main button when it has one, and waits until the counts stop
   moving (at most 60 seconds).
4. A row is marked as an upload when one host received at least as many bytes as the smallest test file after the file
   was chosen. Every such host is listed. A host on that list is not automatically where the file went: some pages
   also send large amounts of data to error-reporting or analytics services. The guide names the host whose request
   carried the file (an upload path such as `/upload` or a PUT to a storage address, at about the file's size), and the
   JSON file shows that request.
5. A row with no upload counts only if the job finished on the page (a download button or a result was shown). This
   was checked by hand on the private screenshots and is visible in `visibleTextAtEnd`.

## Limits

- The test shows what each page did on that day, from one network location, in Chromium. Pages change, and some show
  different versions to different visitors.
- One site refused the automated headless browser; that row was run in a visible browser window and says so in its
  `browser` field.
- Sending a file is not proof of misuse. Many services say they delete files after a set time. This test cannot see
  what a server does with a file after it arrives.
