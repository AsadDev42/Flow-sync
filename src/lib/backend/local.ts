/**
 * LOCAL backend implementation — the clearly-flagged demo fallback.
 *
 * Used only when no Firebase project is configured (see src/lib/backend).
 * Data lives in browser localStorage, seeded from localData.ts. This is a
 * development convenience so the app stays runnable with the demo user; it
 * is NOT the real backend and must never ship as one.
 *
 * The query-builder surface intentionally mirrors the repository calls in
 * src/lib/db.ts (from/select/insert/update/delete/upsert + eq/in/is/order/
 * limit/single/maybeSingle) so the repository layer is backend-agnostic:
 * the Firestore implementation in firestore.ts exposes the same surface.
 */
import {
  DEMO_USER,
  DEMO_SESSION,
  DEFAULT_WORKSPACE,
  DEFAULT_TEAM_MEMBERS,
  localStore,
} from './localData';

const DB_KEY = 'flowsync_local_db_v1';

const EMPTY_TABLES = [
  'organizations', 'organization_members', 'workspace_settings',
  'project_members', 'subtasks', 'task_comments', 'task_attachments',
  'channel_members', 'message_reactions', 'calendar_event_participants',
  'reminder_schedules', 'screen_recordings', 'sop_documents', 'integrations',
  'workspace_invites', 'notifications', 'activity_logs', 'ai_conversations',
  'ai_messages', 'time_entries', 'leave_types', 'leave_balances', 'clients',
  'leave_requests', 'pay_profiles', 'salary_components', 'payroll_runs',
  'payroll_items', 'payslips', 'advances',
];

type Row = Record<string, any>;

// ── Realtime event bus ──────────────────────────────────────────────────────
// Every LocalQueryBuilder write emits an event here; localChannel() (below)
// subscribes handlers to it and replays matching events in the Supabase
// realtime payload shape ({ eventType, new, old, table }).

export interface LocalBusEvent {
  table: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: Row | null;
  old: Row | null;
}

type BusListener = (event: LocalBusEvent) => void;
const busListeners = new Set<BusListener>();

export function emitLocalEvent(event: LocalBusEvent) {
  for (const listener of [...busListeners]) {
    try { listener(event); } catch { /* a bad listener must not break writes */ }
  }
}

export function subscribeLocalBus(listener: BusListener): () => void {
  busListeners.add(listener);
  return () => { busListeners.delete(listener); };
}

function seed(): Record<string, Row[]> {
  const tables: Record<string, Row[]> = {};
  for (const t of EMPTY_TABLES) tables[t] = [];
  tables.projects = localStore.getProjects();
  tables.tasks = localStore.getTasks();
  tables.channels = localStore.getChannels();
  tables.messages = localStore.getMessages();
  tables.calendar_events = localStore.getCalendar();
  tables.reminders = localStore.getReminders();
  tables.files = localStore.getFiles();
  tables.folders = [];
  tables.workspaces = [DEFAULT_WORKSPACE as Row];
  tables.workspace_settings = [
    { workspace_id: (DEFAULT_WORKSPACE as Row).id, settings: (DEFAULT_WORKSPACE as Row).appearance },
  ];
  tables.profiles = DEFAULT_TEAM_MEMBERS as Row[];
  tables.workspace_members = (DEFAULT_TEAM_MEMBERS as Row[]).map((m) => ({
    workspace_id: (DEFAULT_WORKSPACE as Row).id,
    user_id: m.id,
    role: m.role,
    status: m.status,
    profiles: m,
  }));
  tables.activity_logs = [
    { id: 'act_1', action: 'Deployed FlowSync v2 to Production', user_id: 'usr_asad_01', created_at: new Date(Date.now() - 1000 * 60 * 30).toISOString() },
    { id: 'act_2', action: 'Updated task "Interactive Kanban drag & drop"', user_id: 'usr_asad_01', created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString() },
  ];
  return tables;
}

function loadDb(): Record<string, Row[]> {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* corrupted storage → reseed */ }
  const tables = seed();
  saveDb(tables);
  return tables;
}

function saveDb(tables: Record<string, Row[]>) {
  try { localStorage.setItem(DB_KEY, JSON.stringify(tables)); } catch { /* quota */ }
}

function genId(): string {
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

interface Filter { col: string; val: any; op: string }

export class LocalQueryBuilder {
  private table: string;
  private action: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private payload: any = null;
  private filters: Filter[] = [];
  private orderBy?: { col: string; ascending: boolean };
  private limitCount?: number;
  private isSingle = false;
  private isMaybeSingle = false;

  constructor(table: string) { this.table = table; }

  select(_cols?: string) { if (this.action !== 'select') return this; return this; }
  insert(rows: any) { this.action = 'insert'; this.payload = rows; return this; }
  update(values: any) { this.action = 'update'; this.payload = values; return this; }
  delete() { this.action = 'delete'; return this; }
  upsert(row: any) { this.action = 'upsert'; this.payload = row; return this; }
  eq(col: string, val: any) { this.filters.push({ col, val, op: 'eq' }); return this; }
  neq(col: string, val: any) { this.filters.push({ col, val, op: 'neq' }); return this; }
  in(col: string, val: any[]) { this.filters.push({ col, val, op: 'in' }); return this; }
  is(col: string, val: any) { this.filters.push({ col, val, op: 'is' }); return this; }
  filter(col: string, op: string, val: any) { this.filters.push({ col, val, op }); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.orderBy = { col, ascending: opts?.ascending !== false }; return this; }
  limit(n: number) { this.limitCount = n; return this; }
  range(from: number, to: number) { this.limitCount = to - from + 1; return this; }
  single() { this.isSingle = true; return this; }
  maybeSingle() { this.isMaybeSingle = true; return this; }

  private matches(row: Row): boolean {
    return this.filters.every((f) => {
      const v = row[f.col];
      switch (f.op) {
        case 'eq': return v === f.val;
        case 'neq': return v !== f.val;
        case 'in': return Array.isArray(f.val) && f.val.includes(v);
        case 'is': return v === f.val;
        case 'gt': return v > f.val;
        case 'gte': return v >= f.val;
        case 'lt': return v < f.val;
        case 'lte': return v <= f.val;
        default: return true;
      }
    });
  }

  private execute() {
    const tables = loadDb();
    const rows = tables[this.table] ?? (tables[this.table] = []);

    if (this.action === 'insert' || this.action === 'upsert') {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r: Row) => ({
        id: r.id ?? genId(),
        created_at: r.created_at ?? new Date().toISOString(),
        ...r,
      }));
      const events: LocalBusEvent[] = [];
      for (const row of incoming) {
        if (this.action === 'upsert') {
          const idx = rows.findIndex((r) => r.id === row.id);
          if (idx >= 0) {
            const old = { ...rows[idx] };
            rows[idx] = { ...rows[idx], ...row };
            events.push({ table: this.table, eventType: 'UPDATE', new: { ...rows[idx] }, old });
            continue;
          }
        }
        rows.push(row);
        events.push({ table: this.table, eventType: 'INSERT', new: { ...row }, old: null });
      }
      saveDb(tables);
      for (const e of events) emitLocalEvent(e);
      const data = this.isSingle || this.isMaybeSingle ? incoming[0] ?? null : incoming;
      return { data, error: null, count: incoming.length };
    }

    if (this.action === 'update') {
      const updated: Row[] = [];
      const events: LocalBusEvent[] = [];
      for (const row of rows) {
        if (this.matches(row)) {
          const old = { ...row };
          Object.assign(row, this.payload);
          updated.push(row);
          events.push({ table: this.table, eventType: 'UPDATE', new: { ...row }, old });
        }
      }
      saveDb(tables);
      for (const e of events) emitLocalEvent(e);
      const data = this.isSingle || this.isMaybeSingle ? updated[0] ?? null : updated;
      return { data, error: null, count: updated.length };
    }

    if (this.action === 'delete') {
      const removed = rows.filter((r) => this.matches(r));
      tables[this.table] = rows.filter((r) => !this.matches(r));
      saveDb(tables);
      for (const row of removed) {
        emitLocalEvent({ table: this.table, eventType: 'DELETE', new: null, old: { ...row } });
      }
      return { data: null, error: null, count: rows.length - tables[this.table].length };
    }

    let result = rows.filter((r) => this.matches(r));
    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      result = [...result].sort((a, b) => {
        const av = a[col]; const bv = b[col];
        if (av === bv) return 0;
        const cmp = av < bv ? -1 : 1;
        return ascending ? cmp : -cmp;
      });
    }
    if (this.limitCount) result = result.slice(0, this.limitCount);
    const data = this.isSingle || this.isMaybeSingle ? result[0] ?? null : result;
    return { data, error: null, count: result.length };
  }

  then(onfulfilled?: (value: any) => any, onrejected?: (reason: any) => any) {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
  catch(onrejected?: (reason: any) => any) {
    return Promise.resolve(this.execute()).catch(onrejected);
  }
}

/**
 * Demo auth — the user has explicitly kept the demo user for this phase.
 * Every method resolves with the demo identity; real Firebase Auth wiring
 * replaces this object in a later phase without changing call sites.
 */
export const localAuth = {
  async getUser() { return { data: { user: DEMO_USER }, error: null }; },
  async getSession() { return { data: { session: DEMO_SESSION }, error: null }; },
  onAuthStateChange(callback: (event: string, session: any) => void) {
    setTimeout(() => { try { callback('SIGNED_IN', DEMO_SESSION); } catch { /* noop */ } }, 10);
    return { data: { subscription: { unsubscribe: () => undefined } } };
  },
  async signInWithPassword(_credentials: any) {
    return { data: { user: DEMO_USER, session: DEMO_SESSION }, error: null };
  },
  async signUp(_credentials: any) {
    return { data: { user: DEMO_USER, session: DEMO_SESSION }, error: null };
  },
  async signInWithOAuth(opts: any) {
    if (opts?.options?.redirectTo) window.location.href = opts.options.redirectTo;
    return { data: { provider: opts?.provider || 'google', url: opts?.options?.redirectTo || '#/dashboard' }, error: null };
  },
  async signOut() { return { error: null }; },
  async resetPasswordForEmail(_email: string) { return { data: {}, error: null }; },
  async updateUser(_attrs: any) { return { data: { user: DEMO_USER }, error: null }; },
  mfa: {
    async listFactors() { return { data: { all: [], totp: [], phone: [] }, error: null }; },
    async enroll(_params: any) {
      return { data: null, error: new Error('MFA enrolment is not available in demo mode — it arrives with real Firebase Auth.') };
    },
    async challenge(_params: any) { return { data: null, error: new Error('MFA is not available in demo mode.') }; },
    async verify(_params: any) { return { data: null, error: new Error('MFA is not available in demo mode.') }; },
    async unenroll(_params: any) { return { data: null, error: new Error('MFA is not available in demo mode.') }; },
    async getAuthenticatorAssuranceLevel() { return { data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }; },
  },
};

/**
 * Realtime channels over the local event bus.
 *
 * Mirrors the Supabase surface pages already use:
 *   client.channel(name)
 *     .on('postgres_changes', { event, schema, table, filter }, cb)
 *     .subscribe()
 *   client.removeChannel(channel)
 * `filter` is a single PostgREST eq filter, e.g. "channel_id=eq.<id>".
 * Callbacks receive { eventType, new, old, table, schema }.
 */
interface ChannelHandler {
  type: string;
  config: { event?: string; schema?: string; table?: string; filter?: string };
  cb: (payload: any) => void;
}

export function parseEqFilter(filter?: string): { col: string; val: string } | null {
  if (!filter) return null;
  const m = /^([^=]+)=eq\.(.*)$/.exec(filter.trim());
  return m ? { col: m[1], val: m[2] } : null;
}

export function localChannel(_name: string) {
  const handlers: ChannelHandler[] = [];
  let busUnsubscribe: (() => void) | null = null;

  const dispatch = (event: LocalBusEvent) => {
    for (const h of handlers) {
      if (h.type !== 'postgres_changes') continue;
      if (h.config.table && h.config.table !== event.table) continue;
      if (h.config.event && h.config.event !== '*' && h.config.event !== event.eventType) continue;
      const parsed = parseEqFilter(h.config.filter);
      if (parsed) {
        const row = event.new ?? event.old;
        if (!row || String(row[parsed.col]) !== parsed.val) continue;
      }
      try {
        h.cb({
          eventType: event.eventType,
          new: event.new,
          old: event.old,
          table: event.table,
          schema: h.config.schema ?? 'public',
        });
      } catch { /* listener errors must not break the bus */ }
    }
  };

  const channel: any = {
    on(type: string, config: ChannelHandler['config'], cb: ChannelHandler['cb']) {
      handlers.push({ type, config: config ?? {}, cb });
      return channel;
    },
    subscribe(cb?: (status: string) => void) {
      if (!busUnsubscribe) busUnsubscribe = subscribeLocalBus(dispatch);
      if (cb) setTimeout(() => cb('SUBSCRIBED'), 0);
      return channel;
    },
    unsubscribe() {
      if (busUnsubscribe) { busUnsubscribe(); busUnsubscribe = null; }
      return Promise.resolve('ok');
    },
  };
  return channel;
}

/** Deregisters a local channel's bus listener (used by backend removeChannel). */
export async function localRemoveChannel(channel: any): Promise<void> {
  if (channel && typeof channel.unsubscribe === 'function') {
    await channel.unsubscribe();
  }
}

export const localStorageSurface = {
  async listBuckets() { return { data: [{ id: 'files', name: 'files', public: false }], error: null }; },
  async createBucket(name: string) { return { data: { name }, error: null }; },
  from(_bucket: string) {
    return {
      upload: async (path: string, file: any) => ({ data: { path, fullPath: path, id: path }, error: null }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
      createSignedUrl: async (path: string) => ({ data: { signedUrl: path, signedURL: path }, error: null }),
      list: async () => ({ data: [], error: null }),
      remove: async (_paths: string[]) => ({ data: [], error: null }),
      download: async () => ({ data: null, error: new Error('Downloads are not available in local demo mode.') }),
    };
  },
};
