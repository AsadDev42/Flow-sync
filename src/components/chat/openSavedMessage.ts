import { db } from "@/lib/db";
import type { ChatKind, SavedMessage } from "./later";

export async function canOpenSavedMessage(workspaceId: string, userId: string, kind: ChatKind, saved: SavedMessage) {
  try {
    const { data: auth } = await db.client.auth.getUser();
    if (!userId || auth.user?.id !== userId) return false;
    const { data: channel, error } = await db.client.from("channels")
      .select("id, is_direct, is_private, is_archived")
      .eq("workspace_id", workspaceId).eq("id", saved.conversationId).maybeSingle();
    if (error || !channel || channel.is_archived || (kind === "dm") !== (channel.is_direct === true)) return false;
    if (kind === "dm" || channel.is_direct !== false || channel.is_private !== false) {
      const { data: member, error: memberError } = await db.client.from("channel_members")
        .select("user_id").eq("channel_id", channel.id).eq("user_id", userId).limit(1).maybeSingle();
      if (memberError || !member) return false;
    }
    const { data: message, error: messageError } = await db.client.from("messages")
      .select("id").eq("channel_id", channel.id).eq("id", saved.messageId).maybeSingle();
    return !messageError && message?.id === saved.messageId;
  } catch {
    return false;
  }
}
