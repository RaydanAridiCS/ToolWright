# 029 New tools: HTML, CSS and JavaScript formatters and minifiers

Status: done (2026-12-12)

## Why

The developer category formats JSON, SQL, XML and GraphQL, but not the three languages of the web. "html formatter",
"css minifier" and "javascript beautifier" are among the most searched developer tools, and pasted code often comes
from private projects.

## What to build

1. **Three tools:** `html-formatter`, `css-formatter`, `javascript-formatter`. Each has two actions, format and
   minify, with the size before and after.
2. **Engine.** Compare options before choosing and record sizes and licences in the pull request: a standalone
   formatter build with per-language parsers (large, so it must load on demand in a worker), against smaller
   single-purpose libraries. One shared loader in `packages/tools/src/shared/` serves all three tools, so the engine
   is downloaded once.
3. **Options:** indent width, tabs or spaces, line width, quote style for JavaScript. Keep the list short.
4. **Errors.** A syntax error shows the line and column and keeps the input untouched.
5. **JavaScript scope.** State what is supported (modern JavaScript, JSX and TypeScript only if tested). Minify
   means whitespace and safe syntax shortening; if name mangling is offered, it is off by default and explained.
6. Each tool uses the shared `TransformTool` from `packages/ui/src/transform-tool.tsx`, as `json-formatter` and
   `sql-formatter` do.
7. `meta.ts` for each with a distinct primary keyword, keyword map entries with no overlap between the three or with
   `xml-formatter`, and `related` links among the formatter tools.

## Rules

- The engine must not appear in any shared bundle; extend `packages/tools/tests/bundle-isolation.test.ts`.
- No `eval` or `new Function` on user code, and nothing that needs `'unsafe-eval'` in the content security policy.
  If a library needs it, do not use that library.
- Pasted code is never executed or rendered; the output is shown as text only.
- Licences must fit `CONTRIBUTING.md`.

## Done when

- Each tool formats and minifies a real-world sample and reports a syntax error with its position (unit tests on
  wrappers in `packages/core`, e2e for the worker path).
- Lint, typecheck, unit tests and e2e (privacy, axe) pass; docs generators are run.
