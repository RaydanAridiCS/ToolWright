import type { OptionValues } from "@toolwright/ui";
import { SQL_FORMAT_MAX_CHARS, formatSql, minifySql, type SqlLanguage } from "@toolwright/core/sql";

export function transform(input: string, o: OptionValues): string {
  if (o.action === "minify") return minifySql(input);
  if (input.length > SQL_FORMAT_MAX_CHARS) throw new Error("This SQL is too long to format in one go (over 3 MB). Format it in parts. Minify takes up to 20 MB.");
  try {
    return formatSql(input, {
      language: o.language as SqlLanguage,
      keywordCase: o.keywordCase as "upper" | "lower" | "preserve",
      tabWidth: o.indent === "tab" ? 2 : Number(o.indent),
      useTabs: o.indent === "tab",
    });
  } catch (err) {
    throw new Error(`Could not parse this SQL: ${err instanceof Error ? err.message.split("\n")[0] : "unknown error"}`);
  }
}
