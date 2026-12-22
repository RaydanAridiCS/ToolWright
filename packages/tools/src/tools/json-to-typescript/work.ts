import type { OptionValues } from "@toolwright/ui";
import { jsonToTypeScript } from "@toolwright/core/json";

export const transform = (input: string, o: OptionValues): string =>
  jsonToTypeScript(input, {
    rootName: String(o.rootName).trim() || "Root",
    useType: o.style === "type",
    exportTypes: Boolean(o.exportTypes),
    readonly: Boolean(o.readonly),
  });
