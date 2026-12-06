export type SavedMessage = { conversationId: string; messageId: string };
export type ChatKind = "channel" | "dm";
const isId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
const key = (workspaceId: string, userId: string, kind: ChatKind) =>
  `flowsync:chat-later:${JSON.stringify([workspaceId, userId, kind])}`;

export function sameMessage(left: SavedMessage, right: SavedMessage) {
  return left.conversationId === right.conversationId && left.messageId === right.messageId;
}

export function readLater(workspaceId: string, userId: string, kind: ChatKind): SavedMessage[] {
  if (!workspaceId || !userId) return [];
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(key(workspaceId, userId, kind)) ?? "[]");
    if (!Array.isArray(rows)) return [];
    return rows.slice(0, 100).flatMap((row) =>
      isId(row?.conversationId) && isId(row?.messageId)
        ? [{ conversationId: row.conversationId, messageId: row.messageId }] : []);
  } catch {
    return [];
  }
}

export function updateLater(workspaceId: string, userId: string, kind: ChatKind, message: SavedMessage, remove: boolean) {
  if (!workspaceId || !userId || !isId(message.conversationId) || !isId(message.messageId)) return false;
  const rows = readLater(workspaceId, userId, kind).filter((row) => !sameMessage(row, message));
  if (!remove && rows.length >= 100) return false;
  if (!remove) rows.unshift({ conversationId: message.conversationId, messageId: message.messageId });
  try {
    localStorage.setItem(key(workspaceId, userId, kind), JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}
