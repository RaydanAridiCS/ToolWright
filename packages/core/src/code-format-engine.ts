/**
 * Heavy formatting and minification engine for HTML, CSS and JavaScript.
 * Uses Prettier standalone + per-language plugins for formatting, CSSO for CSS minification,
 * Terser for JavaScript minification, and `minifyHtmlCore` for HTML minification.
 *
 * Keep this module OUT of `packages/core/src/index.ts`. At runtime it is imported only by
 * `packages/tools/src/shared/code-format.worker.ts` (enforced by bundle-isolation.test.ts).
 */

import * as prettier from "prettier/standalone";
import htmlPlugin from "prettier/plugins/html";
import postcssPlugin from "prettier/plugins/postcss";
import babelPlugin from "prettier/plugins/babel";
import estreePlugin from "prettier/plugins/estree";
// @ts-expect-error TS7016: csso ships without TypeScript declarations
import * as csso from "csso";
import { minify as terserMinify } from "terser";
import {
  formatSyntaxError,
  minifyHtmlCore,
  normalizePrintWidth,
  validateCodeInput,
  type CodeFormatOptions,
  type CodeLanguage,
} from "./code-format";

interface CssoModule {
  minify(css: string, options?: { restructure?: boolean }): { css: string };
}

const cssoEngine = csso as unknown as CssoModule;

const LANGUAGE_LABELS: Record<CodeLanguage, string> = {
  html: "HTML",
  css: "CSS",
  javascript: "JavaScript",
};

/**
 * Formats or minifies HTML, CSS or JavaScript.
 * Never executes or evaluates user code; throws a readable syntax error with line/column on invalid input.
 */
export async function transformCode(
  language: CodeLanguage,
  input: string,
  options: CodeFormatOptions,
): Promise<string> {
  const label = LANGUAGE_LABELS[language];
  const source = validateCodeInput(input, label);
  const useTabs = options.indent === "tab";
  const tabWidth = useTabs ? 2 : options.indent === "4" ? 4 : 2;
  const printWidth = normalizePrintWidth(options.printWidth);

  try {
    if (language === "html") {
      if (options.action === "format") {
        return await prettier.format(source, {
          parser: "html",
          plugins: [htmlPlugin],
          tabWidth,
          useTabs,
          printWidth,
        });
      }
      // Validate HTML syntax with Prettier's HTML parser so malformed markup reports line/column.
      await prettier.format(source, {
        parser: "html",
        plugins: [htmlPlugin],
      });
      return minifyHtmlCore(source);
    }

    if (language === "css") {
      if (options.action === "format") {
        return await prettier.format(source, {
          parser: "css",
          plugins: [postcssPlugin],
          tabWidth,
          useTabs,
          printWidth,
        });
      }
      // Validate CSS syntax with Prettier's PostCSS parser first so broken CSS always reports line/column.
      await prettier.format(source, {
        parser: "css",
        plugins: [postcssPlugin],
      });
      const minified = cssoEngine.minify(source, { restructure: true }).css;
      return minified.length <= source.length ? minified : source;
    }

    // JavaScript
    if (options.action === "format") {
      return await prettier.format(source, {
        parser: "babel",
        plugins: [babelPlugin, estreePlugin],
        tabWidth,
        useTabs,
        printWidth,
        singleQuote: Boolean(options.singleQuote),
      });
    }

    const res = await terserMinify(source, {
      compress: true,
      mangle: Boolean(options.mangle),
      format: { comments: false },
    });
    const code = res.code ?? "";
    return code.length <= source.length ? code : source;
  } catch (err) {
    throw formatSyntaxError(err, label);
  }
}
