export const chatEmojis = [
  { emoji: "👍", label: "Thumbs up" },
  { emoji: "❤️", label: "Heart" },
  { emoji: "🔥", label: "Fire" },
  { emoji: "🎉", label: "Celebrate" },
  { emoji: "👏", label: "Clap" },
  { emoji: "👀", label: "Eyes" },
  { emoji: "✅", label: "Check mark" },
] as const;

export type ReactionRow = { emoji: string; user_id: string; id?: string };

export function describeEmoji(emoji: string) {
  return chatEmojis.find((entry) => entry.emoji === emoji)?.label ?? emoji;
}

export function summarizeReactions(rows: ReactionRow[], userId?: string) {
  const groups = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.emoji || !row.user_id) continue;
    if (!groups.has(row.emoji)) groups.set(row.emoji, new Set());
    groups.get(row.emoji)!.add(row.user_id);
  }
  return [...groups].map(([emoji, people]) => ({ emoji, count: people.size, selected: !!userId && people.has(userId) }));
}
