import type { OptionValues } from "@toolwright/ui";
import { formatGraphql, minifyGraphql } from "@toolwright/core/graphql-formatter";

export const transform = (input: string, o: OptionValues): string =>
  o.action === "minify" ? minifyGraphql(input) : formatGraphql(input, { indent: o.indent === "tab" ? "tab" : Number(o.indent) });
