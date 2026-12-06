import { db as client } from './backend';

async function assertActor(userId: string) {
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user || user.id !== userId) throw new Error('Sign in as the conversation participant.');
}
async function assertWorkspace(workspaceId: string, userId: string) {
  await assertActor(userId);
  const { data, error } = await client.from('workspace_members').select('id').eq('workspace_id', workspaceId).eq('user_id', userId);
  if (error) throw error;
  if (!data?.length) throw new Error('You are not a member of this workspace.');
}
const pendingDirectConversations = new Map<string, Promise<any>>();

function unwrap(result: any) {
  if (result.error) throw new Error(result.error.message || 'Messaging operation failed.');
  return result.data || [];
}
async function byIds(table: string, field: string, ids: string[]): Promise<any[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  const pages: any[][] = [];
  for (let index = 0; index < unique.length; index += 30) pages.push(unwrap(await client.from(table).select('*').in(field, unique.slice(index, index + 30))));
  return pages.flat();
}

export function otherDmMember(channel: any, userId: string) {
  return channel.channel_members?.find((m: any) => m.user_id !== userId);
}
export function formatConversation(channel: any, userId: string) {
  const other = otherDmMember(channel, userId);
  const name = other?.profiles?.name || other?.profiles?.full_name || channel.displayName || 'Direct conversation';
  return { ...channel, displayName: name, avatar: name.split(' ').map((s: string) => s[0]).join('').slice(0, 2).toUpperCase() };
}

export async function listConversations(workspaceId: string, userId: string, direct: boolean) {
  await assertWorkspace(workspaceId, userId);
  const channels = unwrap(await client.from('channels').select('*').eq('workspace_id', workspaceId));
  const memberships = await byIds('channel_members', 'channel_id', channels.map((c: any) => c.id));
  const profiles = await byIds('profiles', 'id', memberships.map(m => m.user_id));
  return channels
    .filter((c: any) => direct ? c.is_direct === true : c.is_direct !== true)
    .map((c: any) => ({ ...c, channel_members: memberships.filter(m => m.channel_id === c.id).map(m => ({ ...m, profiles: profiles.find(p => p.id === m.user_id) })) }))
    .filter((c: any) => (!direct && !c.is_private) || c.channel_members.some((m: any) => m.user_id === userId))
    .map((c: any) => direct ? formatConversation(c, userId) : c);
}

export async function getOrCreateDirectConversation(workspaceId: string, userId: string, recipientId: string) {
  await assertActor(userId);
  if (!recipientId || recipientId === userId) throw new Error('Choose another workspace member.');
  const key = JSON.stringify([workspaceId, ...[userId, recipientId].sort()]);
  const pending = pendingDirectConversations.get(key);
  if (pending) return pending;
  const creation = createDirectConversation(workspaceId, userId, recipientId);
  pendingDirectConversations.set(key, creation);
  try { return await creation; }
  finally { if (pendingDirectConversations.get(key) === creation) pendingDirectConversations.delete(key); }
}

async function createDirectConversation(workspaceId: string, userId: string, recipientId: string) {
  const people = unwrap(await client.from('workspace_members').select('*').eq('workspace_id', workspaceId));
  if (![userId, recipientId].every(id => people.some((m: any) => m.user_id === id))) throw new Error('Both people must belong to this workspace.');
  const current = await listConversations(workspaceId, userId, true);
  const existing = current.find(c => c.channel_members.length === 2 && c.channel_members.some((m: any) => m.user_id === recipientId));
  if (existing) return existing;
  // Deterministic IDs make rapid retries converge instead of creating extra DMs.
  const id = 'dm_' + [workspaceId, ...[userId, recipientId].sort()].map(part => `${part.length}_${encodeURIComponent(part)}`).join('_');
  const found = unwrap(await client.from('channels').select('*').eq('id', id));
  let channel = found[0];
  if (!channel) channel = unwrap(await client.from('channels').insert({ id, workspace_id: workspaceId, name: 'Direct conversation', is_private: true, is_direct: true, created_by: userId }).select().single());
  for (const uid of [userId, recipientId]) {
    const { error } = await client.from('channel_members').upsert({ id: `${id}_${encodeURIComponent(uid)}`, workspace_id: workspaceId, channel_id: id, user_id: uid });
    if (error) throw new Error(error.message);
  }
  return (await listConversations(workspaceId, userId, true)).find(c => c.id === channel.id) || channel;
}

export async function listConversationMessages(workspaceId: string, channelId: string, userId: string) {
  await assertWorkspace(workspaceId, userId);
  const channels = unwrap(await client.from('channels').select('*').eq('id', channelId).eq('workspace_id', workspaceId));
  const channel = channels[0];
  if (!channel) throw new Error('Conversation is not in this workspace.');
  if (channel.is_private || channel.is_direct) {
    const membership = unwrap(await client.from('channel_members').select('*').eq('channel_id', channelId).eq('user_id', userId));
    if (!membership.length) throw new Error('You are not a member of this conversation.');
  }
  const messages = unwrap(await client.from('messages').select('*').eq('channel_id', channelId).order('created_at', { ascending: true }));
  const profiles = await byIds('profiles', 'id', messages.map((m: any) => m.user_id));
  const reactions = await byIds('message_reactions', 'message_id', messages.map((m: any) => m.id));
  const enriched = messages.map((m: any) => ({ ...m, profiles: profiles.find(p => p.id === m.user_id), message_reactions: reactions.filter(r => r.message_id === m.id) }));
  return enriched.map((m: any) => ({ ...m, parent: m.parent_id ? enriched.find((p: any) => p.id === m.parent_id) || null : null }));
}

export function formatMessage(message: any, userId: string, people: any[] = []) {
  const person = people.find(p => p.id === message.user_id);
  const name = message.profiles?.name || message.profiles?.full_name || person?.name || (message.user_id === userId ? 'You' : 'Workspace member');
  return {
    ...message, user: name, avatar: name.split(' ').map((s: string) => s[0]).join('').slice(0, 2).toUpperCase(),
    time: message.created_at ? new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
    content: message.content || '', isMe: message.user_id === userId, type: message.message_type || 'text',
    fileUrl: message.file_url, filePath: message.file_path || null,
    replyTo: message.parent ? { user: message.parent.profiles?.name || 'Workspace member', content: message.parent.content || 'Attachment' } : null,
    attachments: message.file_url ? [{ name: message.file_name || 'Attachment', url: message.file_url, path: message.file_path || null }] : [],
    reactions: message.message_reactions || [],
  };
}
