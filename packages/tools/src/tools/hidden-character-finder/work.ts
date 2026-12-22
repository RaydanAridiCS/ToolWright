import { cleanHiddenCharacters, scanHiddenCharacters, type HiddenGroup } from "@toolwright/core/hidden-character-finder";

export interface CleanOptions {
  groups: HiddenGroup[];
  alsoLeftAlone: boolean;
}

export const details = (input: string, options: CleanOptions) => ({ scan: scanHiddenCharacters(input), cleaned: cleanHiddenCharacters(input, options) });
