import type { OptionValues } from "@toolwright/ui";
import { jsonToYaml, yamlToJson } from "@toolwright/core/convert";

export const transform = (input: string, o: OptionValues): string =>
  o.direction === "yaml-json" ? yamlToJson(input, Number(o.indent)) : jsonToYaml(input, { indent: Number(o.indent), sortKeys: Boolean(o.sortKeys) });
