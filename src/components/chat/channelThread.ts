type ThreadKey = { id: string; parentId?: string | null };

export function threadRoot<T extends ThreadKey>(rows: Map<string, T>, selected: string): T | null {
  let row = rows.get(selected);
  const seen = new Set<string>();
  while (row?.parentId && rows.has(row.parentId)) {
    if (seen.has(row.id)) return null;
    seen.add(row.id);
    row = rows.get(row.parentId);
  }
  return row ?? null;
}

export function indexThreads<T extends ThreadKey>(messages: T[]) {
  const byId = new Map(messages.map((message) => [message.id, message]));
  const repliesByRoot = new Map<string, T[]>();
  const rootsById = new Map<string, T>();
  for (const message of messages) {
    const root = threadRoot(byId, message.id);
    if (!root) continue;
    rootsById.set(message.id, root);
    if (root.id === message.id) continue;
    const replies = repliesByRoot.get(root.id) ?? [];
    replies.push(message);
    repliesByRoot.set(root.id, replies);
  }
  return { byId, repliesByRoot, rootsById };
}

/** Legacy replies and explicit broadcasts stay in the main channel. */
export function isThreadOnlyReply(message: ThreadKey & { threadOnly?: boolean }) {
  return message.threadOnly === true && Boolean(message.parentId);
}
