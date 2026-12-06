import fs from "node:fs";
import path from "node:path";
import { buildInitialFlowsyncTables } from "../src/lib/mcp/seedData";
import {
  createDefaultMcpConfig,
  type McpAuditEntry,
  type McpBackendClient,
  type McpConfig,
  type QueryBuilderSurface,
} from "../src/lib/mcp/types";

export type Row = Record<string, any>;
export type TableMap = Record<string, Row[]>;

export interface StoreChangeEvent {
  table: string;
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new: Row | null;
  old: Row | null;
}

const DEFAULT_USER = {
  id: "usr_asad_01",
  aud: "authenticated",
  role: "authenticated",
  email: "pixel2tech42@gmail.com",
  user_metadata: { full_name: "Asad Farooq", name: "Asad Farooq" },
};

interface Filter {
  col: string;
  val: any;
  op: string;
}

function genId(prefix = "id"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

class NodeQueryBuilder implements QueryBuilderSurface {
  private table: string;
  private store: NodeFlowsyncStore;
  private action: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private payload: any = null;
  private filters: Filter[] = [];
  private orderBy?: { col: string; ascending: boolean };
  private limitCount?: number;
  private isSingle = false;
  private isMaybeSingle = false;

  constructor(store: NodeFlowsyncStore, table: string) {
    this.store = store;
    this.table = table;
  }

  select(_cols?: string) {
    return this;
  }
  insert(rows: any) {
    this.action = "insert";
    this.payload = rows;
    return this;
  }
  update(values: any) {
    this.action = "update";
    this.payload = values;
    return this;
  }
  delete() {
    this.action = "delete";
    return this;
  }
  upsert(row: any) {
    this.action = "upsert";
    this.payload = row;
    return this;
  }
  eq(col: string, val: any) {
    this.filters.push({ col, val, op: "eq" });
    return this;
  }
  neq(col: string, val: any) {
    this.filters.push({ col, val, op: "neq" });
    return this;
  }
  in(col: string, val: any[]) {
    this.filters.push({ col, val, op: "in" });
    return this;
  }
  is(col: string, val: any) {
    this.filters.push({ col, val, op: "is" });
    return this;
  }
  filter(col: string, op: string, val: any) {
    this.filters.push({ col, val, op });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, ascending: opts?.ascending !== false };
    return this;
  }
  limit(n: number) {
    this.limitCount = n;
    return this;
  }
  range(from: number, to: number) {
    this.limitCount = to - from + 1;
    return this;
  }
  single() {
    this.isSingle = true;
    return this;
  }
  maybeSingle() {
    this.isMaybeSingle = true;
    return this;
  }

  private matches(row: Row): boolean {
    return this.filters.every((f) => {
      const v = row[f.col];
      switch (f.op) {
        case "eq":
          return v === f.val;
        case "neq":
          return v !== f.val;
        case "in":
          return Array.isArray(f.val) && f.val.includes(v);
        case "is":
          return v === f.val;
        case "gt":
          return v > f.val;
        case "gte":
          return v >= f.val;
        case "lt":
          return v < f.val;
        case "lte":
          return v <= f.val;
        default:
          return true;
      }
    });
  }

  private execute() {
    const tables = this.store.readTables();
    const rows = tables[this.table] ?? (tables[this.table] = []);

    if (this.action === "insert" || this.action === "upsert") {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r: Row) => ({
        id: r.id ?? genId(),
        created_at: r.created_at ?? new Date().toISOString(),
        ...r,
      }));
      const events: StoreChangeEvent[] = [];
      for (const row of incoming) {
        if (this.action === "upsert") {
          const idx = rows.findIndex((r) => r.id === row.id);
          if (idx >= 0) {
            const old = { ...rows[idx] };
            rows[idx] = { ...rows[idx], ...row };
            events.push({ table: this.table, eventType: "UPDATE", new: { ...rows[idx] }, old });
            continue;
          }
        }
        rows.push(row);
        events.push({ table: this.table, eventType: "INSERT", new: { ...row }, old: null });
      }
      this.store.writeTables(tables, events);
      const data = this.isSingle || this.isMaybeSingle ? incoming[0] ?? null : incoming;
      return { data, error: null, count: incoming.length };
    }

    if (this.action === "update") {
      const updated: Row[] = [];
      const events: StoreChangeEvent[] = [];
      for (const row of rows) {
        if (this.matches(row)) {
          const old = { ...row };
          Object.assign(row, this.payload);
          updated.push(row);
          events.push({ table: this.table, eventType: "UPDATE", new: { ...row }, old });
        }
      }
      this.store.writeTables(tables, events);
      const data = this.isSingle || this.isMaybeSingle ? updated[0] ?? null : updated;
      return { data, error: null, count: updated.length };
    }

    if (this.action === "delete") {
      const removed = rows.filter((r) => this.matches(r));
      tables[this.table] = rows.filter((r) => !this.matches(r));
      const events: StoreChangeEvent[] = removed.map((r) => ({
        table: this.table,
        eventType: "DELETE",
        new: null,
        old: { ...r },
      }));
      this.store.writeTables(tables, events);
      return { data: null, error: null, count: removed.length };
    }

    let result = rows.filter((r) => this.matches(r));
    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      result = [...result].sort((a, b) => {
        const av = a[col];
        const bv = b[col];
        if (av === bv) return 0;
        if (av === null || av === undefined) return ascending ? 1 : -1;
        if (bv === null || bv === undefined) return ascending ? -1 : 1;
        const cmp = av < bv ? -1 : 1;
        return ascending ? cmp : -cmp;
      });
    }
    if (this.limitCount) result = result.slice(0, this.limitCount);
    const data = this.isSingle || this.isMaybeSingle ? result[0] ?? null : result;
    return { data, error: null, count: result.length };
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

export class NodeFlowsyncStore implements McpBackendClient {
  private dbFile: string;
  private configFile: string;
  private logsFile: string;
  private listeners = new Set<(payload: { tables: TableMap; events: StoreChangeEvent[] }) => void>();
  private configListeners = new Set<(config: McpConfig) => void>();
  private auditListeners = new Set<(entry: McpAuditEntry) => void>();

  constructor(rootDir = process.cwd()) {
    this.dbFile = path.join(rootDir, ".flowsync-mcp-db.json");
    this.configFile = path.join(rootDir, ".flowsync-mcp-config.json");
    this.logsFile = path.join(rootDir, ".flowsync-mcp-logs.json");
  }

  auth = {
    getUser: async () => ({ data: { user: DEFAULT_USER }, error: null }),
  };

  from(table: string): QueryBuilderSurface {
    return new NodeQueryBuilder(this, table);
  }

  hasPersistedDb(): boolean {
    return fs.existsSync(this.dbFile);
  }

  readTables(): TableMap {
    try {
      if (fs.existsSync(this.dbFile)) {
        const raw = fs.readFileSync(this.dbFile, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // Corrupted file -> reseed below
    }
    const seeded = buildInitialFlowsyncTables();
    this.persistJson(this.dbFile, seeded);
    return seeded;
  }

  writeTables(tables: TableMap, events: StoreChangeEvent[] = [], notify = true) {
    this.persistJson(this.dbFile, tables);
    if (notify && events.length > 0) {
      for (const listener of [...this.listeners]) {
        try {
          listener({ tables, events });
        } catch {
          // ignore subscriber failure
        }
      }
    }
  }

  replaceTablesFromClient(tables: TableMap, events: StoreChangeEvent[] = []) {
    this.persistJson(this.dbFile, tables);
    if (events.length > 0) {
      for (const listener of [...this.listeners]) {
        try {
          listener({ tables, events });
        } catch {
          // ignore subscriber failure
        }
      }
    }
  }

  getConfig(): McpConfig {
    try {
      if (fs.existsSync(this.configFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.configFile, "utf8"));
        return createDefaultMcpConfig(parsed);
      }
    } catch {
      // fall through to default
    }
    const initial = createDefaultMcpConfig();
    this.persistJson(this.configFile, initial);
    return initial;
  }

  updateConfig(patch: Partial<McpConfig>): McpConfig {
    const current = this.getConfig();
    const next = createDefaultMcpConfig({
      ...current,
      ...patch,
      allowedModules: {
        ...current.allowedModules,
        ...(patch.allowedModules || {}),
      },
      updatedAt: new Date().toISOString(),
    });
    this.persistJson(this.configFile, next);
    for (const listener of [...this.configListeners]) {
      try {
        listener(next);
      } catch {
        // ignore
      }
    }
    return next;
  }

  getLogs(): McpAuditEntry[] {
    try {
      if (fs.existsSync(this.logsFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.logsFile, "utf8"));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  }

  appendLog(entry: McpAuditEntry) {
    const logs = [entry, ...this.getLogs()].slice(0, 100);
    this.persistJson(this.logsFile, logs);
    for (const listener of [...this.auditListeners]) {
      try {
        listener(entry);
      } catch {
        // ignore
      }
    }
  }

  clearLogs() {
    this.persistJson(this.logsFile, []);
  }

  subscribeChanges(listener: (payload: { tables: TableMap; events: StoreChangeEvent[] }) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribeConfig(listener: (config: McpConfig) => void): () => void {
    this.configListeners.add(listener);
    return () => this.configListeners.delete(listener);
  }

  subscribeAudit(listener: (entry: McpAuditEntry) => void): () => void {
    this.auditListeners.add(listener);
    return () => this.auditListeners.delete(listener);
  }

  private persistJson(filePath: string, data: unknown) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  }
}
