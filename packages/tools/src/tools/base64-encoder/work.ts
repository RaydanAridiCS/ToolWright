import type { OptionValues } from "@toolwright/ui";
import { base64Decode, base64Encode } from "@toolwright/core/encoding";

export const transform = (input: string, o: OptionValues): string => (o.direction === "decode" ? base64Decode(input) : base64Encode(input, { urlSafe: Boolean(o.urlSafe), padding: Boolean(o.padding) }));
