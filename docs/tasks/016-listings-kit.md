# 016 Listings kit: ready-to-paste entries for directories and lists

Status: todo

Owner: agent drafts, owner submits

## Why

On 2026-12-06 no outside site linked to toolwright.com apart from its own profiles. Directories of alternatives and
curated lists of open-source and privacy tools are where people look for exactly this kind of project, and a listing
is a real link that takes minutes once the text exists.

## What to build

1. A file `owner-notes/07-listings.md` (git-ignored) with a table of places to list the project: name, URL of the
   submission page, what it asks for, whether it is free, and status (not sent, sent, live). Research each one on the
   day: candidates are AlternativeTo (as an alternative to the PDF and image services named in task 005), Product
   Hunt, open-source directories, privacy tool lists, and "awesome" lists on GitHub for PDF, privacy and browser
   tools. Leave out anything that asks for payment or a reciprocal link.
2. For each place, the exact text to paste, written to its limits: name, one-line tagline, short description (about
   60 words), long description (about 200 words), categories or tags, and which screenshot from `docs/images/` to
   attach.
3. A short "how to submit a pull request to an awesome list" note, with the one-line entry in each list's own format.
4. If a listing needs an image size that does not exist, add it to `social-assets/src/` and render it with
   `node scripts/render-brand-assets.mjs`.

## Rules

- Every sentence must be true: no user counts, ratings or "best" claims. The same honesty rules as the site.
- The owner submits and decides about Product Hunt timing. The agent does not create accounts, post, or open pull
  requests on other people's repositories.
- Do not name a competitor negatively in any listing text.

## Done when

- The table has at least 12 places with submission text for each, and the owner has what he needs to submit them
  without writing anything.
