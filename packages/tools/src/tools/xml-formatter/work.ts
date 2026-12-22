import type { OptionValues } from "@toolwright/ui";
import { describeValidation, formatXml, jsonToXml, minifyXml, validateXml, xmlToJson, type IndentChoice } from "@toolwright/core/xml-formatter";

type Mode = "format" | "minify" | "check" | "to-json" | "from-json";

export function transform(input: string, o: OptionValues): string {
  const indent: IndentChoice = o.indent === "4" ? 4 : o.indent === "tab" ? "tab" : 2;
  switch (o.mode as Mode) {
    case "format":
      return formatXml(input, indent);
    case "minify":
      return minifyXml(input, { keepComments: Boolean(o.keepComments) });
    case "check":
      return describeValidation(validateXml(input));
    case "to-json":
      return xmlToJson(input, { indent });
    case "from-json":
      return jsonToXml(input, { indent, rootName: String(o.rootName ?? ""), declaration: Boolean(o.declaration) });
  }
}
