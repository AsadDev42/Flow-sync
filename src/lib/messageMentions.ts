const normalize = (text: string) => text.normalize("NFC").toLowerCase();
const mentionStart = /(^|[^\p{L}\p{M}\p{N}_@])@/gu;
const wordContinues = /^[\p{L}\p{M}\p{N}_-]/u;

/** Resolve textual mentions only among known conversation participants. */
export function resolveMentionedMembers(content: string, names: ReadonlyMap<string, string>): Set<string> {
  const text = normalize(content);
  const aliases = new Map<string, Set<string>>();
  for (const [userId, displayName] of names) {
    const name = normalize(displayName.trim().replace(/\s+/gu, " "));
    if (!name) continue;
    for (const alias of new Set([name, name.split(" ")[0]])) {
      const candidates = aliases.get(alias) ?? new Set<string>();
      candidates.add(userId);
      aliases.set(alias, candidates);
    }
  }
  const longestFirst = [...aliases].sort(([left], [right]) => right.length - left.length);
  const mentioned = new Set<string>();
  for (const mention of text.matchAll(mentionStart)) {
    const afterAt = text.slice(mention.index + mention[0].length);
    for (const [alias, candidates] of longestFirst) {
      if (!afterAt.startsWith(alias) || wordContinues.test(afterAt.slice(alias.length))) continue;
      // A full name takes precedence; a duplicate/ambiguous name notifies nobody.
      if (candidates.size === 1) mentioned.add(candidates.values().next().value!);
      break;
    }
  }
  return mentioned;
}
