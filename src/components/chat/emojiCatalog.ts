import { chatEmojis } from "./reactions";

export const emojiCategories = [
  [0, "Smileys & emotion"],
  [1, "People & body"],
  [3, "Animals & nature"],
  [4, "Food & drink"],
  [5, "Travel & places"],
  [6, "Activities"],
  [7, "Objects"],
  [8, "Symbols"],
  [9, "Flags"],
] as const;

export type Emoji = { emoji: string; label: string; category: number; terms: string };
const labels = new Map(chatEmojis.map(({ emoji, label }) => [emoji as string, label as string]));
const cap = (label: string) => label[0].toUpperCase() + label.slice(1);

let catalogPromise: Promise<Emoji[]> | undefined;
let variantsPromise: Promise<Emoji[]> | undefined;

export function loadEmojiCatalog() {
  return catalogPromise ??= import("./emoji-data/catalog.json").then(({ default: rows }) =>
    (rows as [string, string, number, string][]).map(([emoji, label, category, tags]) => {
      const accessibleName = labels.get(emoji) ?? cap(label);
      labels.set(emoji, accessibleName);
      return { emoji, label: accessibleName, category, terms: `${label} ${tags}` };
    }),
  ).catch((err) => {
    catalogPromise = undefined;
    throw err;
  });
}

export function loadEmojiVariants() {
  return variantsPromise ??= Promise.all([loadEmojiCatalog(), import("./emoji-data/variants.json")])
    .then(([catalog, { default: rows }]) => {
      const bases = new Map(catalog.map((row) => [row.emoji, row]));
      return (rows as [string, [string, string][]][]).flatMap(([emoji, variants]) => {
        const base = bases.get(emoji);
        if (!base) return [];
        return variants.map(([variant, name]) => {
          const label = `${base.label}: ${name}`;
          labels.set(variant, label);
          return { ...base, emoji: variant, label };
        });
      });
    }).catch((err) => {
      variantsPromise = undefined;
      throw err;
    });
}

export const emojiReactionLabel = (emoji: string) => labels.get(emoji) ?? emoji;
export const emojiHasSkinTone = (emoji: string) => /[🏻🏼🏽🏾🏿]/u.test(emoji);

export function searchEmoji(entries: Emoji[], query: string, category?: number) {
  const value = query.trim().toLocaleLowerCase("en");
  const words = value.split(/\s+/).filter(Boolean);
  const matches = entries.filter((entry) => {
    if (category !== undefined && category !== entry.category) return false;
    if (!value || entry.emoji === value) return true;
    const haystack = `${entry.label} ${entry.terms}`.toLocaleLowerCase("en");
    return words.every((word) => haystack.includes(word));
  });
  if (!value) return matches;
  // Exact symbol or accessible name comes first, then name prefixes and tags.
  const score = (entry: Emoji) => {
    const name = entry.label.toLocaleLowerCase("en");
    return entry.emoji === value ? 0 : name === value ? 1 : name.startsWith(value) ? 2 : 3;
  };
  return matches.sort((a, b) => score(a) - score(b));
}
