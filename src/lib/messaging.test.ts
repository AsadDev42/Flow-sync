import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NodeFlowsyncStore } from '../../mcp/store';
const state = vi.hoisted(() => ({ client: null as any }));
vi.mock('./backend', () => ({ db: { auth: { getUser: () => state.client.auth.getUser() }, from: (table: string) => state.client.from(table) } }));
import { formatMessage, getOrCreateDirectConversation, listConversations, listConversationMessages } from './messaging';

describe('messaging conversation scope and persistence', () => {
  let folder: string;
  const ws = 'ws_flowsync_main'; const me = 'usr_asad_01';
  beforeEach(() => { folder = fs.mkdtempSync(path.join(os.tmpdir(), 'flowsync-messaging-')); state.client = new NodeFlowsyncStore(folder); });
  afterEach(() => { if (!path.resolve(folder).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('Unexpected test folder'); fs.rmSync(folder, { recursive: true, force: true }); });
  it('deduplicates concurrent DM requests and enriches the recipient without embedded joins', async () => {
    const [first, second] = await Promise.all([getOrCreateDirectConversation(ws, me, 'usr_sarah_02'), getOrCreateDirectConversation(ws, me, 'usr_sarah_02')]);
    expect(first.id).toBe(second.id);
    expect(first.displayName).toBe('Sarah Khan');
    const rows = (await state.client.from('channels').select('*').eq('id', first.id)).data;
    expect(rows).toHaveLength(1);
    expect(first.channel_members).toHaveLength(2);
    expect((await getOrCreateDirectConversation(ws, me, 'usr_sarah_02')).id).toBe(first.id);
  });
  it('rejects self, outside-workspace and impersonated conversation access', async () => {
    await expect(getOrCreateDirectConversation(ws, me, me)).rejects.toThrow(/another/);
    await expect(getOrCreateDirectConversation(ws, me, 'outsider')).rejects.toThrow(/belong/);
    await expect(listConversations(ws, 'usr_sarah_02', true)).rejects.toThrow(/Sign in/);
    await expect(listConversations('other-workspace', me, false)).rejects.toThrow(/not a member/);
  });
  it('does not return private channels to a non-member or messages from a different workspace', async () => {
    await state.client.from('channels').insert({ id: 'private-test', workspace_id: ws, name: 'Private', is_private: true, is_direct: false });
    await state.client.from('channel_members').insert({ id: 'private-member', workspace_id: ws, channel_id: 'private-test', user_id: 'usr_sarah_02' });
    expect((await listConversations(ws, me, false)).some(c => c.id === 'private-test')).toBe(false);
    await expect(listConversationMessages(ws, 'private-test', me)).rejects.toThrow(/not a member/);
    const dm = await getOrCreateDirectConversation(ws, me, 'usr_sarah_02');
    await state.client.from('channels').update({ workspace_id: 'other-workspace' }).eq('id', dm.id);
    await expect(listConversationMessages(ws, dm.id, me)).rejects.toThrow(/not in this workspace/);
  });
  it('loads real authors, reactions and reply parents and never labels another author as me', async () => {
    const dm = await getOrCreateDirectConversation(ws, me, 'usr_sarah_02');
    await state.client.from('messages').insert([{ id: 'first', workspace_id: ws, channel_id: dm.id, user_id: 'usr_sarah_02', content: 'Review needed', created_at: '2026-12-06T09:00:00Z' }, { id: 'reply', workspace_id: ws, channel_id: dm.id, user_id: me, content: 'Done', parent_id: 'first', created_at: '2026-12-06T09:01:00Z' }]);
    await state.client.from('message_reactions').insert({ id: 'reaction', message_id: 'first', user_id: me, emoji: 'like' });
    const messages = await listConversationMessages(ws, dm.id, me);
    expect(messages.map(m => m.id)).toEqual(['first', 'reply']);
    expect(formatMessage(messages[0], me)).toMatchObject({ user: 'Sarah Khan', isMe: false });
    expect(messages[0].message_reactions).toHaveLength(1);
    expect(formatMessage(messages[1], me).replyTo).toEqual({ user: 'Sarah Khan', content: 'Review needed' });
  });
});
