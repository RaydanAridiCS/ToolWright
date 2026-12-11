# 040 Supply chain: updates, audits and pinned actions

Status: done (2026-12-11)

## Why

Every tool runs other people's code in the visitor's browser, next to their files. Today `.npmrc` sets
`audit=false`, there is no automated update or vulnerability check, the CI actions are pinned by tag rather than by
commit, and the "MIT-compatible licences" rule in `CONTRIBUTING.md` is checked by eye. A compromised or vulnerable
dependency is the most realistic way the privacy promise could be broken without anyone editing the site's own code.

## What to build

1. **Automated updates.** Add `.github/dependabot.yml` (or Renovate; pick one and say why) for npm and for GitHub
   Actions: weekly, grouped by kind (development tools, framework, tool libraries), security updates opened at once.
   Keep the exact pins on the heavy libraries (`pdfjs-dist`, `mermaid`, `mammoth` and the others pinned in the package
   files) as separate, never-grouped updates, because each needs a manual check of the tool that uses it.
2. **Audit in CI.** A job in `.github/workflows/ci.yml` that runs `pnpm audit --prod` and fails on high and critical
   findings, with a documented way to accept a finding that does not apply (a short allow list with a reason and a
   review date). `audit=false` in `.npmrc` can stay for local installs if the CI job exists; say so in a comment.
3. **Pin actions by commit.** Replace `@v4`-style references in the workflow with full commit hashes and a comment
   naming the version. Set `permissions: contents: read` at the top of the workflow.
4. **Static analysis.** Add GitHub's CodeQL workflow for JavaScript and TypeScript on pull requests and weekly.
5. **Release age.** pnpm can refuse packages published very recently. Read the documentation for the pnpm version
   in `package.json`, and set a minimum age of a few days in the workspace settings if it is supported.
6. **Licence check.** A script (for example `scripts/check-licenses.mjs`) that reads the installed production
   dependencies and fails on a licence outside an allow list, run in CI. Record any existing exception with its
   reason.
7. **Install scripts.** `pnpm-workspace.yaml` already limits which packages may run build scripts. Document that
   list and the reason for each entry in `docs/maintainers.md`.
8. Update `SECURITY.md` with how dependency reports are handled.

## Rules

- No secrets are added to the repository or to workflow files. The workflows need no token beyond the default.
- CI time should grow by no more than about three minutes; CodeQL runs as its own workflow.
- Do not bulk-upgrade dependencies in this task. Fix only what the first audit run reports as high or critical, each
  with the tool it affects tested.

## Done when

- A pull request that adds a package with a known high-severity advisory fails CI (shown once on a throwaway branch).
- Actions are pinned by commit, the update bot has opened its first grouped pull request, and the licence check
  passes.
- `docs/maintainers.md` explains each new check and how to handle a failure.
