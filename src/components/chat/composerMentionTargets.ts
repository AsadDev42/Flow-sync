export type ComposerParticipant = { id: string; name: string; status?: string; inviteId?: string };

export function composerMentionTargets(
  teammates: readonly ComposerParticipant[],
  actorId: string,
  explicitParticipants?: ReadonlySet<string>,
) {
  const named = new Map(teammates
    .filter(person => !person.inviteId && person.status === "Active" && (!explicitParticipants || explicitParticipants.has(person.id)))
    .map(person => [person.id, person.name.trim().replace(/\s+/gu, " ")]));
  const frequencies = new Map<string, number>();
  for (const name of named.values()) {
    const key = name.normalize("NFC").toLowerCase();
    for (const alias of new Set([key, key.split(" ")[0]])) {
      frequencies.set(alias, (frequencies.get(alias) ?? 0) + 1);
    }
  }
  return [...named]
    .filter(([id, name]) => id !== actorId && name && frequencies.get(name.normalize("NFC").toLowerCase()) === 1)
    .map(([id, name]) => ({ id, name }));
}
