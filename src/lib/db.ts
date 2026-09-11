import { supabase } from './supabase';

export const db = {
  supabase,

  // ── Projects ──────────────────────────────────────────────────────────────
  projects: {
    list: async (workspaceId: string) => {
      const { data, error } = await supabase.from('projects').select('*, project_members(user_id, profiles(name, avatar_url))').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('projects').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('projects').update(data).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('projects').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Tasks ─────────────────────────────────────────────────────────────────
  tasks: {
    list: async (projectId: string) => {
      const { data, error } = await supabase.from('tasks').select('*, profiles:assignee_id(name, avatar_url)').eq('project_id', projectId).order('position', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('tasks').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('tasks').update(data).eq('id', id).select();
      if (error) throw error;
      if (!result || result.length === 0) throw new Error("Update failed or unauthorized");
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('tasks').delete().eq('id', id);
      if (error) throw error;
    },
    listWorkspaceTasks: async (workspaceId: string) => {
      const { data: projects } = await supabase.from('projects').select('id').eq('workspace_id', workspaceId);
      if (!projects || projects.length === 0) return [];
      const projectIds = projects.map((p: any) => p.id);
      const { data, error } = await supabase.from('tasks').select('*, projects(name), profiles:assignee_id(name, avatar_url)').in('project_id', projectIds).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    }
  },

  // ── Subtasks ──────────────────────────────────────────────────────────────
  subtasks: {
    list: async (taskId: string) => {
      const { data, error } = await supabase.from('subtasks').select('*').eq('task_id', taskId).order('position', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('subtasks').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('subtasks').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('subtasks').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Task Comments ─────────────────────────────────────────────────────────
  taskComments: {
    list: async (taskId: string) => {
      const { data, error } = await supabase.from('task_comments').select('*, profiles:user_id(name, avatar_url)').eq('task_id', taskId).order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('task_comments').insert([data]).select();
      if (error) throw error;
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('task_comments').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Channels ──────────────────────────────────────────────────────────────
  channels: {
    list: async (workspaceId: string) => {
      const { data, error } = await supabase.from('channels')
        .select('*, channel_members(user_id), messages(created_at)')
        .eq('workspace_id', workspaceId)
        .eq('is_direct', false)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    listDirect: async (workspaceId: string) => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      const { data: memberChannels, error: memberError } = await supabase.from('channel_members').select('channel_id').eq('user_id', user.id);
      if (memberError) throw memberError;
      if (!memberChannels || memberChannels.length === 0) return [];
      const channelIds = memberChannels.map((mc: any) => mc.channel_id);
      const { data, error } = await supabase.from('channels')
        .select('*, channel_members(user_id, profiles(name, avatar_url)), messages(created_at)')
        .eq('workspace_id', workspaceId)
        .eq('is_direct', true)
        .in('id', channelIds);
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('channels').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('channels').update(data).eq('id', id).select();
      if (error) throw error;
      return result[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('channels').delete().eq('id', id);
      if (error) throw error;
    },
    addMember: async (channelId: string, userId: string) => {
      const { error } = await supabase.from('channel_members').insert([{ channel_id: channelId, user_id: userId }]);
      if (error && error.code !== '23505') throw error; // ignore duplicate
    },
    updateLastRead: async (channelId: string) => {
      // Disabled to prevent schema errors without manual SQL
      return;
    }
  },

  // ── Messages ──────────────────────────────────────────────────────────────
  messages: {
    list: async (channelId: string) => {
      const { data, error } = await supabase.from('messages')
        .select(`*, profiles:user_id(name, avatar_url), message_reactions(id, emoji, user_id, profiles(name)), parent:parent_id(id, content, profiles(name))`)
        .eq('channel_id', channelId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('messages').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('messages').update(data).eq('id', id).select().single();
      if (error) throw error;
      return result;
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('messages').delete().eq('id', id);
      if (error) throw error;
    },
    addReaction: async (messageId: string, emoji: string) => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: existing } = await supabase.from('message_reactions').select('id').eq('message_id', messageId).eq('user_id', user.id).eq('emoji', emoji).single();
      if (existing) {
        await supabase.from('message_reactions').delete().eq('id', existing.id);
      } else {
        await supabase.from('message_reactions').insert({ message_id: messageId, user_id: user.id, emoji });
      }
    }
  },

  // ── Notifications ─────────────────────────────────────────────────────────
  notifications: {
    list: async (workspaceId: string, userId: string) => {
      const { data, error } = await supabase.from('notifications').select('*').eq('workspace_id', workspaceId).eq('user_id', userId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('notifications').insert([data]).select();
      if (error) throw error;
      return result[0];
    },
    markRead: async (id: string) => {
      const { data: result, error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    markAllRead: async (workspaceId: string, userId: string) => {
      const { error } = await supabase.from('notifications').update({ is_read: true }).eq('workspace_id', workspaceId).eq('user_id', userId);
      if (error) throw error;
    }
  },

  // ── Folders ───────────────────────────────────────────────────────────────
  folders: {
    list: async (workspaceId: string) => {
      const { data, error } = await supabase.from('folders').select('*').eq('workspace_id', workspaceId).order('name', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('folders').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('folders').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('folders').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Files ─────────────────────────────────────────────────────────────────
  files: {
    list: async (workspaceId: string, folderId?: string | null) => {
      let query = supabase.from('files').select('*').eq('workspace_id', workspaceId);
      if (folderId !== undefined) {
        if (folderId === null) query = query.is('folder_id', null);
        else query = query.eq('folder_id', folderId);
      }
      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('files').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('files').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('files').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Activity Logs ─────────────────────────────────────────────────────────
  activity: {
    log: async (workspaceId: string, action: string, entityType: string, entityId: string, details: any = {}) => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        await supabase.from('activity_logs').insert({ workspace_id: workspaceId, user_id: user.id, action, entity_type: entityType, entity_id: entityId, details });
      } catch (e) { console.error("Failed to log activity:", e); }
    },
    listForEntity: async (entityId: string) => {
      const { data, error } = await supabase.from('activity_logs').select('*, profiles(name, avatar_url)').eq('entity_id', entityId).order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    }
  },

  // ── Calendar ──────────────────────────────────────────────────────────────
  calendar: {
    list: async (workspaceId: string) => {
      const { data, error } = await supabase.from('calendar_events')
        .select('*, calendar_event_participants(user_id, status, profiles(name, avatar_url, email))')
        .eq('workspace_id', workspaceId)
        .order('start_time', { ascending: true });
      if (error) throw error;
      return data;
    },
    create: async (data: any, participants?: string[]) => {
      const { data: result, error } = await supabase.from('calendar_events').insert([data]).select().single();
      if (error) throw error;
      const newEvent = result;
      if (participants && participants.length > 0) {
        await supabase.from('calendar_event_participants').insert(participants.map(userId => ({ event_id: newEvent.id, user_id: userId, status: 'Pending' })));
        await supabase.from('notifications').insert(participants.map(userId => ({ workspace_id: data.workspace_id, user_id: userId, title: 'New Meeting Invitation', content: `You have been invited to ${newEvent.title}`, type: 'meeting', link: '/calendar' })));
      }
      return newEvent;
    },
    update: async (id: string, data: any, participants?: string[]) => {
      const { data: result, error } = await supabase.from('calendar_events').update(data).eq('id', id).select();
      if (error) throw error;
      const updatedEvent = result[0];
      if (participants !== undefined) {
        await supabase.from('calendar_event_participants').delete().eq('event_id', id);
        if (participants.length > 0) {
          await supabase.from('calendar_event_participants').insert(participants.map(userId => ({ event_id: id, user_id: userId, status: 'Pending' })));
        }
      }
      return updatedEvent;
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('calendar_events').delete().eq('id', id);
      if (error) throw error;
    },
    updateParticipantStatus: async (eventId: string, status: string) => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      await supabase.from('calendar_event_participants').update({ status }).eq('event_id', eventId).eq('user_id', user.id);
    }
  },

  // ── AI ────────────────────────────────────────────────────────────────────
  ai: {
    listConversations: async (userId: string) => {
      const { data, error } = await supabase.from('ai_conversations').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    createConversation: async (data: any) => {
      const { data: result, error } = await supabase.from('ai_conversations').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    updateConversation: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('ai_conversations').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    deleteConversation: async (id: string) => {
      const { error } = await supabase.from('ai_conversations').delete().eq('id', id);
      if (error) throw error;
    },
    listMessages: async (conversationId: string) => {
      const { data, error } = await supabase.from('ai_messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    addMessage: async (data: any) => {
      const { data: result, error } = await supabase.from('ai_messages').insert([data]).select().single();
      if (error) throw error;
      return result;
    }
  },

  // ── Screen Recordings ─────────────────────────────────────────────────────
  recordings: {
    list: async (workspaceId: string) => {
      const { data, error } = await supabase.from('screen_recordings').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('screen_recordings').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('screen_recordings').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('screen_recordings').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── SOPs ──────────────────────────────────────────────────────────────────
  sops: {
    list: async (workspaceId: string) => {
      const { data, error } = await supabase.from('sop_documents').select('*, profiles:created_by(name, avatar_url)').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('sop_documents').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('sop_documents').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('sop_documents').delete().eq('id', id);
      if (error) throw error;
    }
  },

  // ── Time Entries ──────────────────────────────────────────────────────────
  timeEntries: {
    list: async (workspaceId: string, userId?: string) => {
      let q = supabase.from('time_entries').select('*, tasks(title), projects(name)').eq('workspace_id', workspaceId);
      if (userId) q = q.eq('user_id', userId);
      const { data, error } = await q.order('start_time', { ascending: false });
      if (error) throw error;
      return data;
    },
    create: async (data: any) => {
      const { data: result, error } = await supabase.from('time_entries').insert([data]).select().single();
      if (error) throw error;
      return result;
    },
    update: async (id: string, data: any) => {
      const { data: result, error } = await supabase.from('time_entries').update(data).eq('id', id).select();
      if (error) throw error;
      return result?.[0];
    },
    delete: async (id: string) => {
      const { error } = await supabase.from('time_entries').delete().eq('id', id);
      if (error) throw error;
    }
  }
};
