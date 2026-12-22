import type { OptionValues } from "@toolwright/ui";
import { csvToJson, jsonToCsv, type Delimiter } from "@toolwright/core/convert";

export const transform = (input: string, o: OptionValues): string =>
  o.direction === "csv-json"
    ? csvToJson(input, { header: Boolean(o.header), typed: Boolean(o.typed), unflatten: Boolean(o.unflatten) })
    : jsonToCsv(input, { delimiter: o.delimiter as Delimiter, flatten: Boolean(o.flatten), header: Boolean(o.header) });
