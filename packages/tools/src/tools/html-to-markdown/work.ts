import type { OptionValues } from "@toolwright/ui";
import { htmlToMarkdown } from "@toolwright/core/html-to-markdown";

export const transform = (input: string, o: OptionValues): string =>
  htmlToMarkdown(input, { bullet: o.bullet as "-" | "*" | "+", links: Boolean(o.links), images: Boolean(o.images) });
