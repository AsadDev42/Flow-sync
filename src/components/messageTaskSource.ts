export type MessageTaskSource = {
  workspaceId: string;
  conversationId: string;
  messageId: string;
  kind: "channel" | "dm";
  scope: "shared" | "personal";
};

const key = (workspaceId: string, userId: string, taskId: string) =>
  `flowsync:message-source:${JSON.stringify([workspaceId, userId, taskId])}`;

export function isMessageTaskSource(value: unknown): value is MessageTaskSource {
  if (value === null || typeof value !== "object") return false;
  const s = value as Partial<MessageTaskSource>;
  return typeof s.workspaceId === "string" && !!s.workspaceId
    && typeof s.conversationId === "string" && !!s.conversationId
    && typeof s.messageId === "string" && !!s.messageId
    && (s.kind === "channel" || s.kind === "dm")
    && (s.scope === "personal" || (s.kind === "channel" && s.scope === "shared"));
}

export function savePersonalSource(source: MessageTaskSource, userId: string, taskId: string) {
  if (source.scope !== "personal") return false;
  try {
    sessionStorage.setItem(key(source.workspaceId, userId, taskId), JSON.stringify(source));
    return true;
  } catch {
    return false;
  }
}

export function readPersonalSource(workspaceId: string, userId: string, taskId: string): MessageTaskSource | null {
  try {
    const raw = sessionStorage.getItem(key(workspaceId, userId, taskId));
    if (!raw) return null;
    const source: unknown = JSON.parse(raw);
    return isMessageTaskSource(source) && source.scope === "personal" && source.workspaceId === workspaceId ? source : null;
  } catch {
    return null;
  }
}

export function messageRoute(source: MessageTaskSource) {
  const params = new URLSearchParams({
    [source.kind === "dm" ? "chat" : "channel"]: source.conversationId,
    msg: source.messageId,
  });
  return `/${source.kind === "dm" ? "messages" : "channels"}?${params}`;
}
