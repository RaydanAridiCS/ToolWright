import type { OptionValues } from "@toolwright/ui";
import { jsonToSchema, type SchemaDraft } from "@toolwright/core/json-schema-generator";

export const transform = (input: string, o: OptionValues): string =>
  jsonToSchema(input, {
    draft: o.draft as SchemaDraft,
    markRequired: Boolean(o.markRequired),
    detectFormats: Boolean(o.detectFormats),
    noAdditionalProperties: Boolean(o.noAdditionalProperties),
  });
