# Rules for coding agents

Toolwright is a free, open-source toolbox where every tool runs in the visitor's browser. Read this file before any
work. Where it and a task disagree, this file wins; where it and the owner disagree, the owner wins.

## The promise you must not break

1. **Nothing a visitor types or opens leaves their browser.** No `fetch` to another host, no analytics, no third-party
   scripts, fonts or CDNs. The content security policy is `connect-src 'self'` and `e2e/privacy.spec.ts` fails on any
   outside request. The only server code is the request board (`apps/web/src/app/api`, `packages/db`).
2. **Every sentence on the site is true.** State limits plainly. Never overstate security. No ratings, user counts,
   "trusted by" lines or invented numbers. Never write a measurement you did not take.
3. **No accounts, no ads, no cookies.** Do not market the project as self-hostable.
4. **Other companies:** facts only, each with a source link and a date. No adjectives about them, no logos.

## Where things are

- `apps/web`: the Next.js 16 site (App Router). Routes in `src/app`, guides in `src/content/guides.ts`.
- `packages/core`: pure TypeScript logic. No React, no DOM, no network. Every function has unit tests.
- `packages/tools`: one folder per tool, `src/tools/<slug>/meta.ts` and `Tool.tsx`. Shared workers and PDF code in
  `src/shared`. SEO research in `src/seo`.
- `packages/ui`: shared interface parts. `packages/db`: request board schema, service and migrations.
- `e2e`: Playwright specs. `scripts`: generators and checks. `docs`: read the one that matches your work first:
  `docs/writing-a-tool.md`, `docs/design-language.md`, `docs/design-system.md`, `docs/seo.md`, `docs/testing.md`,
  `docs/architecture.md`, `CONTRIBUTING.md`.

Git-ignored folders (`owner-notes/`, `motion-videos/`, `social-shots/`) are private and have their own runbooks. Never
stage them, never copy their content into tracked files, and do not change them unless the task says so. `docs/tasks/`
is private too, with its own rules below.

## How to do a task

Tasks live in `docs/tasks/`. The index and the recommended order are in `docs/tasks/README.md`.

The folder is private and git-ignored: it exists on the owner's machine, not in the public repository. Update the task
file and its README row as described below, but never stage or force-add them, and do not link to them or quote them in
tracked files, commit messages or the site. The owner backs the folder up in a private repository; leave commits and
pushes there to the owner. If the folder is missing, you have the public copy: see `docs/roadmap.md` for open ideas.

1. Do **one task per run**, the one the owner named, or the next `todo` in the recommended order whose dependencies
   are done.
2. Read the whole task file, then the code it names, before changing anything. If the task says something the code
   contradicts, trust the code and say so in your report.
3. Mark it started: `Status: in progress (YYYY-MM-DD)` in the task file and the same in its README row.
4. Do only what the task says. No redesigns, no drive-by refactors, no new behaviour it did not ask for. If you find a
   separate problem, describe it in your report; do not fix it.
5. If a step belongs to the owner (a decision, a dashboard setting, publishing text that names other companies, a
   licence question), do everything else, set `Status: waiting on owner: <what>`, and stop.
6. Run the checks below. When the task's "Done when" list is met and the checks pass, set `Status: done (YYYY-MM-DD)`
   in the file and the README row, and commit the code (not the task files). If something fails and you cannot fix it
   inside the task, do not commit; report what failed with the output.
7. Stop after the task and report (see "Your report"). Do not start the next one.

## Checks

Use pnpm only (never npm or yarn). Node 22.13 or newer.

```bash
pnpm exec eslint apps packages e2e scripts playwright.config.ts vitest.config.ts vitest.setup.ts eslint.config.mjs
pnpm run typecheck
pnpm exec vitest run --maxWorkers=2
```

- `pnpm run lint` also lints the git-ignored private folders and can fail because of them; the scoped command above
  is the one that must pass.
- After adding, renaming or removing a tool folder: `node scripts/gen-registry.mjs`, then `pnpm run docs:tools`.
  After changing keyword data: `pnpm run docs:seo`. The generated files are committed.
- When interface, routing, headers or file handling changed, also run the end-to-end suite on a free port with two
  workers. It builds the site first, so it is slow:
  `E2E_PORT=3217 pnpm exec playwright test --workers=2` (PowerShell: `$env:E2E_PORT=3217; pnpm exec ...`).
  Port 3100, the default, is often used by another project, and Playwright would silently test that one instead.
  Run only the specs that cover your change while working, and the full suite once before the commit.
- A check you could not run is reported as not run. Never say a check passed without its output.

## Code rules

- Logic goes in `packages/core` with unit tests; the tool component stays thin. Validate at boundaries with Zod.
- Start a tool with `pnpm run new-tool` and follow `docs/writing-a-tool.md`, including its "lessons" list.
- Heavy libraries load on demand or in a worker (`packages/tools/tests/bundle-isolation.test.ts` enforces this).
  Pages may not run WebAssembly; it is allowed only from a scoped path such as `/ocr/` (see `apps/web/next.config.ts`).
- Tools that take secrets are not shareable (nothing goes into the URL). Revoke object URLs. Never return a file
  bigger than the input where the tool promises a smaller one.
- User-supplied text, file names, HTML, SVG and Markdown are untrusted: render as text or sanitize; never `eval`.
- New dependencies need a reason, a small size and an MIT-compatible licence. If the licence is not clearly
  compatible, stop and ask.
- Accessibility: every control labelled, keyboard usable, WCAG AA in light and dark themes (axe runs in e2e).
- Tests use generated fixtures. No real documents, photos or personal data.
- Keep a file's existing line endings and wrap prose in docs at 120 characters.

## Design rules (Workshop Ledger)

Tests fail the build on these: no gradients, blur, glow, pill or "eyebrow" badges; no purple, indigo, violet or
**orange**. The words "gradient", "blur", "glow" and "backdrop-" are banned anywhere in source, including names and
copy. Use design tokens, never raw hex. Sharp corners, hard shadows only on pressable things, numbered ledger rows
instead of card grids. Sentence case, no exclamation marks. New interface must use the shared primitives and update
`docs/design-system.md`.

## Copy rules

Per-tool SEO fields have tested length bands and uniqueness rules (`docs/seo.md`, `packages/tools/tests/seo.test.ts`).
Open the tool and check every step and FAQ answer against it before writing. Do not rename a slug to chase a query.

## Git

- One commit per finished task, only when the checks pass. Stage only the files the task touched by path (never
  `git add -A` or `git add .`). Message: `feat|fix|chore|refactor|docs|style|test(scope): concise summary`.
- Never push, amend, force, rebase, reset, merge, tag, stash or skip hooks. The owner pushes; a push to `main` can
  deploy to production.
- No "Co-Authored-By", "Generated with" or any AI attribution in commits or pull requests.
- Never stage `.env*` (except `.env.example`), keys or credentials.

## Machine and safety

- Never read, print or source `.env*` files, key files or anything under a `secrets` folder. Use `.env.example` for
  variable names.
- Never point a script, migration or test at a remote or production database, and never send real email. Against the
  live site, only read with GET or HEAD.
- Do not kill processes or free ports you did not start. Do not run a build while a dev server is running in this
  folder; if one is running and it is not yours, tell the owner instead of stopping it.
- Memory is limited: at most two test workers, one build at a time.
- Before any download or install of about 1 GB or more, say the size and ask first.
- Do not create accounts, post, publish, submit forms or open pull requests anywhere.

## Your report

End every run with:

- the task ID and its new status;
- what changed, as a short list of files;
- **verified:** each check you ran and its result;
- **not verified:** anything you could not check, measure or confirm, and why;
- anything waiting on the owner, and any separate problem you noticed but did not touch;
- the commit hash and message, or the reason there is no commit.
