import { holdText, wholeText, type LongText } from "@toolwright/ui/long-text";

/** What a tool does with its text, in a file of its own so that the page and the worker for long texts run the same code. */
export interface TextWork {
  /** Text in, text out. */
  transform?: (input: string, options: never) => string;
  /** What the tool shows about the text. It has to be something that can be sent to the page. */
  details?: (input: string, options: never) => unknown;
}

export interface TextWorkDone {
  output: string | LongText;
  details: unknown;
}

export async function doTextWork({ transform, details }: TextWork, input: Blob, options: unknown): Promise<TextWorkDone> {
  const text = await wholeText(input);
  return { output: holdText(transform?.(text, options as never) ?? ""), details: details?.(text, options as never) };
}
