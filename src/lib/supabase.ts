import { createClient } from '@supabase/supabase-js';
import { DEMO_USER, DEMO_SESSION, DEFAULT_WORKSPACE, DEFAULT_TEAM_MEMBERS, mockBackend } from './mockBackend';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';

const rawClient = createClient(supabaseUrl, supabaseAnonKey);

// Fallback Mock Data Table Resolver
function getMockTableData(table: string): any[] {
  switch (table) {
    case 'projects':
      return mockBackend.getProjects();
    case 'tasks':
      return mockBackend.getTasks();
    case 'channels':
      return mockBackend.getChannels();
    case 'messages':
      return mockBackend.getMessages();
    case 'calendar':
    case 'calendar_events':
      return mockBackend.getCalendar();
    case 'reminders':
      return mockBackend.getReminders();
    case 'files':
      return mockBackend.getFiles();
    case 'workspaces':
      return [DEFAULT_WORKSPACE];
    case 'workspace_settings':
      return [{ workspace_id: DEFAULT_WORKSPACE.id, settings: DEFAULT_WORKSPACE.appearance }];
    case 'profiles':
      return DEFAULT_TEAM_MEMBERS;
    case 'workspace_members':
      return DEFAULT_TEAM_MEMBERS.map(m => ({
        workspace_id: DEFAULT_WORKSPACE.id,
        user_id: m.id,
        role: m.role,
        status: m.status,
        profiles: m
      }));
    case 'activity_logs':
      return [
        { id: 'act_1', action: 'Deployed FlowSync v2 to Production', user_id: 'usr_asad_01', created_at: new Date(Date.now() - 1000 * 60 * 30).toISOString() },
        { id: 'act_2', action: 'Updated task "Interactive Kanban drag & drop"', user_id: 'usr_asad_01', created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString() },
        { id: 'act_3', action: 'Uploaded FlowSync_Roadmap_2026.pdf', user_id: 'usr_sarah_02', created_at: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString() }
      ];
    default:
      return [];
  }
}

// Chainable mock query builder that mimics Supabase PostgREST builder
class MockQueryBuilder {
  private table: string;
  private action: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private payload: any = null;
  private filters: Array<{ col: string; val: any; op: string }> = [];
  private limitCount?: number;
  private isSingle = false;

  constructor(table: string) {
    this.table = table;
  }

  select(_columns = '*') {
    if (this.action !== 'insert' && this.action !== 'update' && this.action !== 'upsert') {
      this.action = 'select';
    }
    return this;
  }

  insert(values: any) {
    this.action = 'insert';
    this.payload = values;
    return this;
  }

  update(values: any) {
    this.action = 'update';
    this.payload = values;
    return this;
  }

  delete() {
    this.action = 'delete';
    return this;
  }

  upsert(values: any, _options?: any) {
    this.action = 'upsert';
    this.payload = values;
    return this;
  }

  eq(col: string, val: any) {
    this.filters.push({ col, val, op: 'eq' });
    return this;
  }

  neq(col: string, val: any) {
    this.filters.push({ col, val, op: 'neq' });
    return this;
  }

  in(col: string, val: any[]) {
    this.filters.push({ col, val, op: 'in' });
    return this;
  }

  order(_col: string, _opts?: any) {
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  single() {
    this.isSingle = true;
    return this;
  }

  maybeSingle() {
    this.isSingle = true;
    return this;
  }

  private execute() {
    let rows = [...getMockTableData(this.table)];

    if (this.action === 'insert') {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = items.map((item: any) => {
        const row = { id: `${this.table}_${Date.now()}_${Math.random().toString(36).substring(7)}`, created_at: new Date().toISOString(), ...item };
        if (this.table === 'projects') mockBackend.addProject(row);
        else if (this.table === 'tasks') mockBackend.addTask(row);
        else if (this.table === 'channels') mockBackend.addChannel(row);
        else if (this.table === 'messages') mockBackend.addMessage(row);
        else if (this.table === 'calendar' || this.table === 'calendar_events') mockBackend.addCalendarEvent(row);
        else if (this.table === 'reminders') mockBackend.addReminder(row);
        else if (this.table === 'files') mockBackend.addFile(row);
        return row;
      });
      return { data: this.isSingle ? inserted[0] : inserted, error: null, count: inserted.length };
    }

    if (this.action === 'update') {
      const idFilter = this.filters.find(f => f.col === 'id');
      if (idFilter) {
        if (this.table === 'projects') mockBackend.updateProject(idFilter.val, this.payload);
        else if (this.table === 'tasks') mockBackend.updateTask(idFilter.val, this.payload);
        else if (this.table === 'calendar' || this.table === 'calendar_events') mockBackend.updateCalendarEvent(idFilter.val, this.payload);
      }
      return { data: this.isSingle ? this.payload : [this.payload], error: null };
    }

    if (this.action === 'delete') {
      const idFilter = this.filters.find(f => f.col === 'id');
      if (idFilter) {
        if (this.table === 'projects') mockBackend.deleteProject(idFilter.val);
        else if (this.table === 'tasks') mockBackend.deleteTask(idFilter.val);
        else if (this.table === 'calendar' || this.table === 'calendar_events') mockBackend.deleteCalendarEvent(idFilter.val);
      }
      return { data: null, error: null };
    }

    // Apply filters for select
    for (const f of this.filters) {
      if (f.op === 'eq') {
        rows = rows.filter(r => r[f.col] === undefined || r[f.col] === f.val);
      } else if (f.op === 'in' && Array.isArray(f.val)) {
        rows = rows.filter(r => r[f.col] === undefined || f.val.includes(r[f.col]));
      }
    }

    if (this.limitCount) {
      rows = rows.slice(0, this.limitCount);
    }

    const data = this.isSingle ? (rows[0] || null) : rows;
    return { data, error: null, count: rows.length };
  }

  // Promise resolution
  then(onfulfilled?: (value: any) => any, onrejected?: (reason: any) => any) {
    const result = this.execute();
    return Promise.resolve(result).then(onfulfilled, onrejected);
  }

  catch(onrejected?: (reason: any) => any) {
    return Promise.resolve(this.execute()).catch(onrejected);
  }
}

// Resilient Auth implementation
const auth = {
  ...rawClient.auth,
  async getUser() {
    return { data: { user: DEMO_USER }, error: null };
  },
  async getSession() {
    return { data: { session: DEMO_SESSION }, error: null };
  },
  onAuthStateChange(callback: (event: string, session: any) => void) {
    setTimeout(() => {
      try { callback('SIGNED_IN', DEMO_SESSION); } catch {}
    }, 10);
    return {
      data: {
        subscription: {
          unsubscribe: () => {}
        }
      }
    };
  },
  async signInWithPassword(_credentials: any) {
    return {
      data: { user: DEMO_USER, session: DEMO_SESSION },
      error: null
    };
  },
  async signUp(_credentials: any) {
    return {
      data: { user: DEMO_USER, session: DEMO_SESSION },
      error: null
    };
  },
  async signInWithOAuth(opts: any) {
    if (opts?.options?.redirectTo) {
      window.location.href = opts.options.redirectTo;
    }
    return { data: { provider: opts?.provider || 'google', url: opts?.options?.redirectTo || '#/dashboard' }, error: null };
  },
  async signOut() {
    return { error: null };
  },
  async resetPasswordForEmail(_email: string) {
    return { data: {}, error: null };
  }
};

// Export universal supabase client with offline mock fallback
export const supabase: any = {
  auth,
  from(table: string) {
    return new MockQueryBuilder(table);
  },
  channel(_name: string) {
    return {
      on(_event: string, _config: any, _callback?: any) {
        return this;
      },
      subscribe(cb?: any) {
        if (cb) setTimeout(() => cb('SUBSCRIBED'), 0);
        return { unsubscribe: () => {} };
      }
    };
  },
  removeChannel(_channel: any) {
    return Promise.resolve();
  },
  storage: {
    from(_bucket: string) {
      return {
        upload: async (_path: string, file: any) => ({ data: { path: file?.name || 'file' }, error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: [], error: null })
      };
    }
  }
};
