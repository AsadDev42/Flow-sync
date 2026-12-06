import { useCallback, useEffect, useReducer, useRef, type SetStateAction } from "react";

export type ChatAttachment = { name: string; type: "file" | "image"; url: string; path?: string };
type DraftMessage = { id: string; content?: string; user?: string };
type Draft = {
  newMessage: string;
  attachments: ChatAttachment[];
  replyingTo: DraftMessage | null;
  editingMessage: DraftMessage | null;
  textRevision: number;
  sendError: string | null;
};
const emptyDraft: Draft = { newMessage: "", attachments: [], replyingTo: null, editingMessage: null, textRevision: 0, sendError: null };

export type ComposerScope = { workspaceId: string; userId: string; conversationId: string };
const scopeKey = (scope?: ComposerScope) => scope ? JSON.stringify([scope.workspaceId, scope.userId, scope.conversationId]) : undefined;

export type MediaSend = { type: "audio" | "video"; content: string; upload: () => Promise<{ path: string; url: string }> };

function resolve<T>(value: SetStateAction<T>, previous: T) {
  return typeof value === "function" ? (value as (previous: T) => T)(previous) : value;
}

/** In-memory drafts for the currently mounted chat screen; not device sync or server idempotency. */
export function useConversationComposer(scope?: ComposerScope) {
  const key = scopeKey(scope);
  const activeKey = useRef(key);
  activeKey.current = key;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isCurrentScope = () => !!key && mounted.current && activeKey.current === key;
  const drafts = useRef(new Map<string, Draft>());
  const pending = useRef(new Set<string>());
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const draft = key ? drafts.current.get(key) ?? emptyDraft : emptyDraft;
  const update = useCallback((fn: (previous: Draft) => Draft) => {
    if (!key) return;
    const previous = drafts.current.get(key) ?? emptyDraft;
    const next = fn(previous);
    if (next === previous) return;
    if (next.newMessage || next.attachments.length || next.replyingTo || next.editingMessage || next.sendError || pending.current.has(key)) {
      drafts.current.set(key, next);
    } else {
      drafts.current.delete(key);
    }
    if (mounted.current) refresh();
  }, [key]);

  function setNewMessage(value: SetStateAction<string>) {
    update((previous) => ({
      ...previous, newMessage: resolve(value, previous.newMessage), textRevision: previous.textRevision + 1,
    }));
  }
  function setAttachments(value: SetStateAction<ChatAttachment[]>) {
    update((previous) => ({ ...previous, attachments: resolve(value, previous.attachments) }));
  }
  function setReplyingTo(value: DraftMessage | null) {
    update((previous) => ({ ...previous, replyingTo: value }));
  }
  function setEditingMessage(value: DraftMessage | null) {
    update((previous) => ({ ...previous, editingMessage: value }));
  }

  async function send(persist: (draft: Draft) => Promise<void>, media = false) {
    if (!key || pending.current.has(key)) return false;
    const snapshot = drafts.current.get(key) ?? emptyDraft;
    if (!media && !snapshot.newMessage.trim() && !snapshot.attachments.length) return false;
    pending.current.add(key); // Before any rendering, await, upload or database write.
    update((previous) => ({ ...previous, sendError: null }));
    try {
      await persist(snapshot);
      if (!media) {
        update((latest) => {
          const sameEditing = latest.editingMessage === snapshot.editingMessage;
          const sameText = latest.textRevision === snapshot.textRevision;
          const sentAttachment = !snapshot.editingMessage ? snapshot.attachments[0] : undefined;
          return {
            ...latest,
            newMessage: sameText && sameEditing ? "" : latest.newMessage,
            attachments: sentAttachment ? latest.attachments.filter((file) => file !== sentAttachment) : latest.attachments,
            replyingTo: !snapshot.editingMessage && snapshot.replyingTo === latest.replyingTo ? null : latest.replyingTo,
            editingMessage: sameEditing && sameText ? null : latest.editingMessage,
          };
        });
      }
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      update((latest) => ({ ...latest, sendError: "Failed to send message: " + reason }));
      return false;
    } finally {
      pending.current.delete(key);
      const latest = drafts.current.get(key);
      if (latest && !latest.newMessage && !latest.attachments.length && !latest.replyingTo && !latest.editingMessage && !latest.sendError) {
        drafts.current.delete(key);
      }
      if (mounted.current) refresh();
    }
  }

  return {
    ...draft, setNewMessage, setAttachments, setReplyingTo, setEditingMessage, send, isCurrentScope,
    sending: !!key && pending.current.has(key),
  };
}
