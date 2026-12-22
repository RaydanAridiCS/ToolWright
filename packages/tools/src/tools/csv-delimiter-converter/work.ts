import type { OptionValues } from "@toolwright/ui";
import { convertDelimiter, type Delimiter } from "@toolwright/core/convert";

export const transform = (input: string, o: OptionValues): string => convertDelimiter(input, o.from as Delimiter | "auto", o.to as Delimiter);
