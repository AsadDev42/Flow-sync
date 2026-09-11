import { supabase } from './supabase';
import { db } from './db';

interface AIProvider {
  id: string;
  name: string;
  connected: boolean;
  apiKey: string;
  enabled: boolean;
}

export const getAIProvider = (): AIProvider | null => {
  try {
    const saved = localStorage.getItem('onehive_ai_providers');
    if (saved) {
      const providers: AIProvider[] = JSON.parse(saved);
      const active = providers.find(p => p.enabled && p.connected && p.apiKey);
      if (active) return active;
    }
  } catch (e) {
    // ignore
  }
  return null;
};

export const getWorkspaceContext = async (workspaceId: string) => {
  try {
    const projectsList = await db.projects.list(workspaceId).catch(() => []);
    const projectIds = projectsList.map((p: any) => p.id);
    
    let tasksList = [];
    if (projectIds.length > 0) {
      const { data } = await supabase.from('tasks').select('*').in('project_id', projectIds);
      tasksList = data || [];
    }

    const channelsList = await db.channels.list(workspaceId).catch(() => []);
    const meetingsList = await db.calendar.list(workspaceId).catch(() => []);
    const filesList = await db.files.list(workspaceId).catch(() => []);
    
    let remindersList = [];
    const { data: user } = await supabase.auth.getUser();
    if (user?.user) {
      const { data } = await supabase.from('reminders').select('*').eq('workspace_id', workspaceId).eq('user_id', user.user.id);
      remindersList = data || [];
    }

    return `
Workspace Context:
Projects: ${JSON.stringify(projectsList.map((p:any) => ({ id: p.id, name: p.name, status: p.status, health: p.health })))}
Tasks: ${JSON.stringify(tasksList.map((t:any) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, due: t.due_date })))}
Channels: ${JSON.stringify(channelsList.map((c:any) => ({ id: c.id, name: c.name })))}
Meetings: ${JSON.stringify(meetingsList.map((m:any) => ({ title: m.title, time: m.start_time, status: m.status })))}
Files: ${JSON.stringify(filesList.map((f:any) => ({ name: f.name, size: f.size_bytes, date: f.created_at })))}
Reminders: ${JSON.stringify(remindersList.map((r:any) => ({ title: r.title, due: r.due_date, status: r.status })))}
`;
  } catch (e) {
    console.error('Error fetching workspace context:', e);
    return 'Error fetching workspace context.';
  }
};

export const generateAIResponse = async (prompt: string, workspaceId: string, systemPrompt: string = ""): Promise<string> => {
  const provider = getAIProvider();
  
  if (!provider) {
    throw new Error('No AI provider configured. Please connect OpenAI or another provider in settings.');
  }

  const context = await getWorkspaceContext(workspaceId);
  const fullPrompt = `${systemPrompt}\n\n${context}\n\nUser Question: ${prompt}`;

  if (provider.id === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${provider.apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        messages: [
          { role: 'system', content: 'You are OneHive AI, an intelligent workspace assistant. Answer questions based ONLY on the provided workspace context. If the user asks to create a task, schedule a meeting, create a reminder, or perform an action, respond normally AND append a JSON block at the very end of your message wrapped in ```json ... ``` with the action details. For example: {"action": "create_task", "payload": {"title": "New Task", "description": "..."}} or {"action": "create_reminder", "payload": {"title": "Pay hosting", "due_date": "2023-12-01"}}. Keep answers concise and helpful.' },
          { role: 'user', content: fullPrompt }
        ]
      })
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error?.message || 'OpenAI API error');
    }

    const data = await res.json();
    return data.choices[0].message.content;
  }
  
  throw new Error(`Provider ${provider.name} is not fully implemented yet.`);
};
