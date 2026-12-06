type Reply = { id: string; created_at?: string; user_id?: string };
type Mark = { time: number; id: string };
export type ThreadFollows = Record<string, Mark>;
const EMPTY_MARK = { time: 0, id: "" };
const MAX_THREADS = 300;

export function followKey(workspaceId?: string, channelId?: string, userId?: string) {
  return workspaceId && channelId && userId
    ? `flowsync:thread-follows:${JSON.stringify([workspaceId, channelId, userId])}`
    : "";
}

export function readThreadFollows(raw: string | null): ThreadFollows {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return {};
    return Object.fromEntries(parsed.filter((entry) => Array.isArray(entry) && typeof entry[0] === "string" &&
      entry[0] && Number.isFinite(entry[1]?.time) && typeof entry[1]?.id === "string").slice(0, MAX_THREADS));
  } catch {
    return {};
  }
}

export function updateThreadFollows(follows: ThreadFollows, rootId: string, mark: Mark | null): ThreadFollows | null {
  const rows = new Map(Object.entries(follows));
  if (!mark) rows.delete(rootId);
  else {
    if (rows.size >= MAX_THREADS && !rows.has(rootId)) return null;
    rows.set(rootId, mark);
  }
  return Object.fromEntries(rows);
}

const position = (reply: Reply) => ({ time: Date.parse(reply.created_at ?? ""), id: reply.id });
const compare = (a: Mark, b: Mark) => a.time - b.time || (a.id > b.id ? 1 : a.id < b.id ? -1 : 0);

export function newestReply(replies: Reply[]) {
  return replies.map(position).reduce((newest, mark) => Number.isFinite(mark.time) && compare(mark, newest) > 0 ? mark : newest, EMPTY_MARK);
}

export function newReplyCount(replies: Reply[], mark: Mark, userId?: string) {
  return replies.filter((reply) => {
    const point = position(reply);
    return reply.user_id !== userId && Number.isFinite(point.time) && compare(point, mark) > 0;
  }).length;
}
