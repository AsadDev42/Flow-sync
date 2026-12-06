import { useRef, useState } from "react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import type { ReactionRow } from "./reactions";

export function useMessageReactionActions(scope: {
  workspaceId?: string;
  channelId?: string;
  userId?: string;
}, update: (messageId: string, emoji: string, userId: string, reaction: ReactionRow | null) => void) {
  const scopeKey = JSON.stringify([scope.workspaceId, scope.channelId, scope.userId]);
  const current = useRef(scopeKey);
  current.current = scopeKey;
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<Record<string, boolean>>({});

  const keyFor = (messageId: string) => JSON.stringify([scopeKey, messageId]);
  return {
    pending: (messageId: string) => !!pending[keyFor(messageId)],
    async change(messageId: string, emoji: string, enabled: boolean): Promise<boolean> {
      const { workspaceId, channelId, userId } = scope;
      if (!workspaceId || !channelId || !userId) return false;
      const key = keyFor(messageId);
      if (inFlight.current.has(key)) return false;
      inFlight.current.add(key);
      setPending((all) => ({ ...all, [key]: true }));
      try {
        const reaction = await db.messages.setReaction({ workspaceId, channelId, userId, messageId, emoji, enabled });
        if (current.current !== scopeKey) return false;
        update(messageId, emoji, userId, reaction);
        return true;
      } catch {
        if (current.current === scopeKey) toast.error("Couldn’t update this reaction. Try again.");
        return false;
      } finally {
        inFlight.current.delete(key);
        setPending((all) => {
          const next = { ...all };
          delete next[key];
          return next;
        });
      }
    },
  };
}
