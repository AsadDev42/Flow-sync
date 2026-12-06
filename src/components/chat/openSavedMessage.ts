import { db } from "@/lib/db";
import type { ChatKind, SavedMessage } from "./later";

async function findSavedMessage(workspaceId: string, userId: string | undefined, kind: ChatKind, saved: SavedMessage) {
  try {
    const { data: auth } = await db.client.auth.getUser();
    if (!userId || auth.user?.id !== userId) return null;
    const { data: channel, error } = await db.client.from("channels")
      .select("id, name, is_direct, is_private, is_archived")
      .eq("workspace_id", workspaceId).eq("id", saved.conversationId).maybeSingle();
    if (error || !channel || channel.is_archived || (kind === "dm") !== (channel.is_direct === true)) return null;
    if (kind === "dm" || channel.is_direct !== false || channel.is_private !== false) {
      const { data: member, error: memberError } = await db.client.from("channel_members")
        .select("user_id").eq("channel_id", channel.id).eq("user_id", userId).limit(1).maybeSingle();
      if (memberError || !member) return null;
    }
    const { data: message, error: messageError } = await db.client.from("messages")
      .select("id, created_at").eq("channel_id", channel.id).eq("id", saved.messageId).maybeSingle();
    return !messageError && message?.id === saved.messageId ? { channel, message } : null;
  } catch {
    return null;
  }
}

export async function canOpenSavedMessage(workspaceId: string, userId: string | undefined, kind: ChatKind, saved: SavedMessage) {
  return Boolean(await findSavedMessage(workspaceId, userId, kind, saved));
}

export async function getSavedMessageLabel(workspaceId: string, userId: string, kind: ChatKind, saved: SavedMessage) {
  const result = await findSavedMessage(workspaceId, userId, kind, saved);
  if (!result) return null;
  let title = `#${result.channel.name}`;
  if (kind === "dm") {
    title = "Direct message";
    try {
      const { data: members } = await db.client.from("channel_members")
        .select("user_id, profiles(name)").eq("channel_id", saved.conversationId).neq("user_id", userId).limit(3);
      const names = (members ?? []).map((member) => member.profiles?.name).filter(Boolean);
      if (names.length) title = names.join(", ");
    } catch {
      // The exact source remains available even when profile names cannot load.
    }
  }
  return { title, sentAt: result.message.created_at };
}
