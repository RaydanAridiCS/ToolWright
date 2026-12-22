import { csvToMarkdownTable } from "@toolwright/core/convert";

export const transform = (input: string): string => csvToMarkdownTable(input);
