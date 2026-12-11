export interface PaletteEntry {
  readonly label: string;
  readonly aliases?: readonly string[];
  readonly available: boolean;
  readonly shortcut?: string | undefined;
  readonly run?: () => void;
}
function rank(word: string, query: string): number {
  const text = word.toLowerCase();
  if (text === query) return 0;
  if (text.startsWith(query)) return 1;
  let at = 0;
  for (const letter of text) if (letter === query[at]) at++;
  return at === query.length ? 2 : Infinity;
}
export function paletteResults(entries: readonly PaletteEntry[], text: string): PaletteEntry[] {
  const query = text.trim().toLowerCase();
  const matches = entries
    .filter((entry) => entry.available)
    .map((entry) => ({
      entry,
      score: Math.min(
        rank(entry.label, query),
        ...(entry.aliases ?? []).map((alias) => rank(alias, query) + 0.5),
      ),
    }))
    .filter((item) => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score);
  return [
    ...matches.map((item) => item.entry),
    { label: "Search board for '" + text + "'", available: true },
  ];
}
