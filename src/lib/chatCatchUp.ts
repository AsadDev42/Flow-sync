import { backendMode, db } from "./backend";

type CatchUpKind = "channel" | "dm";
export type ChatCatchUpRow = {
  kind: CatchUpKind;
  id: string;
  label: string;
  unread: number;
  latestAt: string;
  firstUnreadId: string;
  href: string;
};

type Channel = { id: string; name?: string; is_direct?: boolean; is_private?: boolean; is_archived?: boolean };
type Member = { channel_id: string; user_id: string; workspace_id?: string | null; last_read_at?: string | null };
type Message = { id: string; channel_id: string; user_id: string; created_at: string };
const inactive = new Set(["pending", "invited", "inactive", "suspended", "removed", "revoked"]);

function routeToUnread(isDirect: boolean, id: string, messageId: string) {
  const params = new URLSearchParams({ [isDirect ? "chat" : "channel"]: id, msg: messageId });
  return `${isDirect ? "/messages" : "/channels"}?${params}`;
}

function grouped<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = map.get(key);
    if (group) group.push(row); else map.set(key, [row]);
  }
  return map;
}

/** Read-only demo queue. The source route marks conversation read only when opened. */
export async function listChatCatchUp(workspaceId: string, userId: string): Promise<ChatCatchUpRow[]> {
  if (backendMode !== "local") throw new Error("Catch-up is available in the browser demo.");
  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || !workspaceId || !userId || auth?.user?.id !== userId) throw new Error("Sign in to use Catch-up.");

  const { data: workspaceMember, error: membershipError } = await db.from("workspace_members")
    .select("status").eq("workspace_id", workspaceId).eq("user_id", userId).limit(1).maybeSingle();
  if (membershipError) throw membershipError;
  if (!workspaceMember || inactive.has(String(workspaceMember.status ?? "").toLowerCase())) throw new Error("Catch-up is not available for this workspace.");

  const [{ data: channels, error: channelError }, { data: memberships, error: memberError }] = await Promise.all([
    db.from("channels").select("id, name, is_direct, is_private, is_archived").eq("workspace_id", workspaceId),
    db.from("channel_members").select("channel_id, user_id, workspace_id, last_read_at").eq("user_id", userId),
  ]);
  if (channelError || memberError) throw channelError ?? memberError;
  const ownByChannel = grouped<Member>((memberships ?? []).filter((member: Member) => member.workspace_id == null || member.workspace_id === workspaceId), (row) => row.channel_id);
  const visible: Channel[] = (channels ?? []).filter((channel: Channel) => !channel.is_archived && (
    (channel.is_direct === false && channel.is_private === false) || ownByChannel.has(channel.id)
  ));
  if (!visible.length) return [];

  const visibleIds = visible.map((channel) => channel.id);
  const { data: messages, error: messageError } = await db.from("messages")
    .select("id, channel_id, user_id, created_at").in("channel_id", visibleIds).neq("user_id", userId);
  if (messageError) throw messageError;
  const byChannel = grouped<Message>(messages ?? [], (row) => row.channel_id);
  const raw = visible.flatMap((channel) => {
    const newestRead = (ownByChannel.get(channel.id) ?? []).reduce((value, item) => {
      const time = Date.parse(item.last_read_at ?? "");
      return Number.isFinite(time) ? Math.max(value, time) : value;
    }, 0);
    const unread = (byChannel.get(channel.id) ?? []).filter((message) => message.id && Date.parse(message.created_at) > newestRead)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
    return unread.length ? [{ channel, unread }] : [];
  });

  const unreadDmIds = raw.filter((entry) => entry.channel.is_direct === true).map((entry) => entry.channel.id);
  const dmNames = new Map<string, string>();
  if (unreadDmIds.length) {
    const { data: dmMembers, error: dmError } = await db.from("channel_members").select("channel_id, user_id, workspace_id")
      .in("channel_id", unreadDmIds).neq("user_id", userId);
    if (dmError) throw dmError;
    const peers: Member[] = (dmMembers ?? []).filter((member: Member) => member.workspace_id == null || member.workspace_id === workspaceId);
    const peerIds = [...new Set(peers.map((member) => member.user_id))];
    if (peerIds.length) {
      const { data: profiles, error: profileError } = await db.from("profiles").select("id, name").in("id", peerIds);
      if (profileError) throw profileError;
      const nameById = new Map<string, string>((profiles ?? []).map((profile: { id: string; name?: string }) => [profile.id, profile.name?.trim() ?? ""]));
      for (const [channelId, members] of grouped(peers, (member) => member.channel_id)) {
        dmNames.set(channelId, [...new Set(members.map((member) => nameById.get(member.user_id)).filter(Boolean))].join(", "));
      }
    }
  }

  const rows: ChatCatchUpRow[] = raw.map(({ channel, unread }) => {
    const isDirect = channel.is_direct === true;
    return {
      kind: isDirect ? "dm" : "channel", id: channel.id,
      label: isDirect ? dmNames.get(channel.id) || "Direct message" : channel.name || "Channel",
      unread: unread.length, latestAt: unread[unread.length - 1].created_at,
      firstUnreadId: unread[0].id, href: routeToUnread(isDirect, channel.id, unread[0].id),
    };
  });
  return rows.sort((a, b) => Date.parse(b.latestAt) - Date.parse(a.latestAt) || a.label.localeCompare(b.label));
}
