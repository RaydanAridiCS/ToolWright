import { assignPlaceholders, findPrivateData, hidePrivateData, type PlaceholderMap, type PrivateKind, type PrivateWord } from "@toolwright/core/hide-private-data";

export interface HideOptions {
  words: readonly PrivateWord[];
  /** Values the visitor wants to leave in the text. */
  keep: ReadonlySet<string>;
  /** Placeholders that are already in a text that was sent. */
  sent: PlaceholderMap;
}

export function details(input: string, { words, keep, sent }: HideOptions) {
  const matches = findPrivateData(input, words);
  const pairs = assignPlaceholders(matches, input, sent);
  const hidden = hidePrivateData(input, matches, pairs, keep);
  const counts = new Map<string, { kind: PrivateKind; count: number }>();
  for (const m of matches) counts.set(m.value, { kind: m.kind, count: (counts.get(m.value)?.count ?? 0) + 1 });
  return { hidden, list: [...counts], pairs };
}
