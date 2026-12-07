/**
 * FIRESTORE backend implementation — the real Google Cloud data layer.
 *
 * Active only when a Firebase project is configured (VITE_FIREBASE_* set and
 * VITE_BACKEND_MODE=firebase). Exposes the same query-builder surface as the
 * local fallback (local.ts) so src/lib/db.ts and the pages never change:
 * collections are top-level and named after the repository's tables.
 *
 * Known, deliberate limitations for this foundation phase (Phase 4 work):
 * - PostgREST-style embedded selects ("*, project_members(...)") are parsed
 *   for the base collection only; joins are resolved by the repository layer
 *   with follow-up queries where needed.
 * - Realtime channels are implemented below with onSnapshot listeners
 *   (firestoreChannel), matching the local backend's payload shape.
 * - Auth is still the demo identity (product decision for this phase);
 *   firebaseAuth is initialised in src/lib/firebase.ts and replaces the
 *   demo auth object in the auth phase.
 */
import {
  collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDocs, getDoc,
  query, where, documentId, runTransaction, writeBatch, orderBy, limit as fsLimit, onSnapshot, type Firestore,
} from 'firebase/firestore';
import {
  ref, uploadBytes, getDownloadURL, listAll, deleteObject, type FirebaseStorage,
} from 'firebase/storage';

import { checkPayrollRows, MAX_ATOMIC_PAYROLL_ITEMS, type FinalisePayroll, type PayrollRow } from "./payrollWrites";
import { workspaceSettingsRecord, type WorkspaceGeneralValues } from "./workspaceGeneral";

export async function saveFirestoreWorkspaceGeneral(fs: Firestore, workspaceId: string, values: WorkspaceGeneralValues) {
  const workspaceRef = doc(fs, "workspaces", workspaceId);
  const settingsRef = doc(fs, "workspace_settings", workspaceId);
  const { name, ...settings } = values;
  await runTransaction(fs, async transaction => {
    const [workspace, previous] = await Promise.all([transaction.get(workspaceRef), transaction.get(settingsRef)]);
    if (!workspace.exists()) throw new Error("This workspace is no longer available.");
    if (name !== undefined) transaction.update(workspaceRef, { name });
    transaction.set(settingsRef, {
      workspace_id: workspaceId,
      settings: { ...workspaceSettingsRecord(previous.data()?.settings), ...settings },
    }, { mergeFields: ["workspace_id", "settings"] });
  });
}

export async function createFirestorePayrollDraft(fs: Firestore, run: PayrollRow, items: PayrollRow[]) {
  checkPayrollRows(items);
  const batch = writeBatch(fs);
  const runRef = doc(collection(fs, "payroll_runs"));
  const created_at = new Date().toISOString();
  batch.set(runRef, { ...run, created_at });
  for (const item of items) {
    batch.set(doc(collection(fs, "payroll_items")), { ...item, created_at, payroll_run_id: runRef.id });
  }
  await batch.commit();
  return { ...run, id: runRef.id, created_at };
}

export function finaliseFirestorePayroll(fs: Firestore, runId: string, itemIds: string[], result: FinalisePayroll) {
  if (itemIds.length > MAX_ATOMIC_PAYROLL_ITEMS) throw new Error("This run exceeds the 450-employee limit.");
  return runTransaction(fs, async transaction => {
    const runRef = doc(fs, "payroll_runs", runId);
    const snapshot = await transaction.get(runRef);
    const data = snapshot.data();
    if (!data || data.status !== "draft") throw new Error("Only draft runs can be finalised");
    const run = { ...data, id: runId };
    const snapshots = await Promise.all(itemIds.map(id => transaction.get(doc(fs, "payroll_items", id))));
    const items = snapshots.flatMap(item => {
      const row = item.data();
      return row && row.payroll_run_id === runId && row.workspace_id === data.workspace_id ? [{ ...row, id: item.id }] : [];
    });
    if (items.length !== itemIds.length) throw new Error("This draft changed. Refresh the run and try again.");
    const { patch, slips } = result(run, items);
    const created_at = new Date().toISOString();
    for (const slip of slips) transaction.set(doc(collection(fs, "payslips")), { ...slip, created_at });
    transaction.update(runRef, patch);
    return { ...run, ...patch };
  });
}

type Row = Record<string, any>;
interface Filter { col: string; val: any; op: string }

export class FirestoreQueryBuilder {
  private table: string;
  private fs: Firestore;
  private action: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private payload: any = null;
  private filters: Filter[] = [];
  private idEquals?: string;
  private orderByClause?: { col: string; ascending: boolean };
  private limitCount?: number;
  private isSingle = false;
  private isMaybeSingle = false;

  constructor(fs: Firestore, table: string) { this.fs = fs; this.table = table; }

  select(_cols?: string) { return this; }
  insert(rows: any) { this.action = 'insert'; this.payload = rows; return this; }
  update(values: any) { this.action = 'update'; this.payload = values; return this; }
  delete() { this.action = 'delete'; return this; }
  upsert(row: any) { this.action = 'upsert'; this.payload = row; return this; }
  eqDocumentId(id: string) { this.idEquals = id; return this; }
  eq(col: string, val: any) { this.filters.push({ col, val, op: '==' }); return this; }
  neq(col: string, val: any) { this.filters.push({ col, val, op: '!=' }); return this; }
  in(col: string, val: any[]) { this.filters.push({ col, val, op: 'in' }); return this; }
  is(col: string, val: any) { this.filters.push({ col, val, op: val === null ? 'is-null' : '==' }); return this; }
  filter(col: string, op: string, val: any) {
    const map: Record<string, string> = { eq: '==', neq: '!=', gt: '>', gte: '>=', lt: '<', lte: '<=' };
    this.filters.push({ col, val, op: map[op] ?? '==' });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) { this.orderByClause = { col, ascending: opts?.ascending !== false }; return this; }
  limit(n: number) { this.limitCount = n; return this; }
  range(from: number, to: number) { this.limitCount = to - from + 1; return this; }
  single() { this.isSingle = true; return this; }
  maybeSingle() { this.isMaybeSingle = true; return this; }

  private buildQuery() {
    const constraints: any[] = [];
    if (this.idEquals !== undefined) constraints.push(where(documentId(), '==', this.idEquals));
    for (const f of this.filters) {
      if (f.op === 'is-null') constraints.push(where(f.col, '==', null));
      else constraints.push(where(f.col, f.op as any, f.val));
    }
    if (this.orderByClause) constraints.push(orderBy(this.orderByClause.col, this.orderByClause.ascending ? 'asc' : 'desc'));
    if (this.limitCount) constraints.push(fsLimit(this.limitCount));
    return query(collection(this.fs, this.table), ...constraints);
  }

  private async execute() {
    try {
      const colRef = collection(this.fs, this.table);

      if (this.action === 'insert' || this.action === 'upsert') {
        const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
        const saved: Row[] = [];
        for (const row of incoming) {
          const { id, ...rest } = row;
          if (this.action === 'upsert' && id) {
            await setDoc(doc(colRef, id), rest, { merge: true });
            saved.push({ id, ...rest });
          } else if (id) {
            await setDoc(doc(colRef, id), rest);
            saved.push({ id, ...rest });
          } else {
            const created = { created_at: new Date().toISOString(), ...rest };
            const refDoc = await addDoc(colRef, created);
            saved.push({ id: refDoc.id, ...created });
          }
        }
        const data = this.isSingle || this.isMaybeSingle ? saved[0] ?? null : saved;
        return { data, error: null, count: saved.length };
      }

      if (this.idEquals !== undefined && !this.filters.length && this.action === 'select') {
        const snapshot = await getDoc(doc(colRef, this.idEquals));
        const row = snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null;
        return { data: this.isSingle || this.isMaybeSingle ? row : row ? [row] : [], error: null, count: row ? 1 : 0 };
      }
      if (this.idEquals !== undefined && this.action === 'update') {
        const refDoc = doc(colRef, this.idEquals);
        const row = await runTransaction(this.fs, async tx => {
          const snapshot = await tx.get(refDoc);
          const previous = snapshot.data();
          if (!previous || !this.filters.every(f => f.op === '==' && previous[f.col] === f.val)) return null;
          tx.update(refDoc, this.payload);
          return { ...previous, ...this.payload, id: snapshot.id };
        });
        return { data: this.isSingle || this.isMaybeSingle ? row : row ? [row] : [], error: null, count: row ? 1 : 0 };
      }
      if (this.action === 'update' || this.action === 'delete') {
        const snap = await getDocs(this.buildQuery());
        let count = 0;
        for (const d of snap.docs) {
          if (this.action === 'update') await updateDoc(d.ref, this.payload);
          else await deleteDoc(d.ref);
          count++;
        }
        const data = this.action === 'update'
          ? (this.isSingle || this.isMaybeSingle ? (snap.docs[0] ? { id: snap.docs[0].id, ...snap.docs[0].data(), ...this.payload } : null) : [])
          : null;
        return { data, error: null, count };
      }

      const snap = await getDocs(this.buildQuery());
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const data = this.isSingle || this.isMaybeSingle ? rows[0] ?? null : rows;
      return { data, error: null, count: rows.length };
    } catch (err: any) {
      return { data: null, error: { message: err?.message ?? String(err), code: err?.code }, count: 0 };
    }
  }

  then(onfulfilled?: (value: any) => any, onrejected?: (reason: any) => any) {
    return this.execute().then(onfulfilled, onrejected);
  }
  catch(onrejected?: (reason: any) => any) {
    return this.execute().catch(onrejected);
  }
}

/**
 * Realtime channels over Firestore onSnapshot.
 *
 * Mirrors the query-builder surface pages already use:
 *   client.channel(name)
 *     .on('postgres_changes', { event, schema, table, filter }, cb)
 *     .subscribe()
 *   client.removeChannel(channel)
 * The single eq filter ("channel_id=eq.<id>") becomes a where() clause.
 * docChanges map added/modified/removed → INSERT/UPDATE/DELETE payloads of
 * the same shape as the local backend ({ eventType, new, old, table }).
 * The initial snapshot is skipped per handler: its docs arrive as "added"
 * changes but are pre-existing state, not realtime events.
 */
export function firestoreChannel(fs: Firestore, _name: string) {
  interface Handler {
    type: string;
    config: { event?: string; schema?: string; table?: string; filter?: string };
    cb: (payload: any) => void;
  }
  const handlers: Handler[] = [];
  let unsubscribes: Array<() => void> = [];

  const channel: any = {
    on(type: string, config: Handler['config'], cb: Handler['cb']) {
      handlers.push({ type, config: config ?? {}, cb });
      return channel;
    },
    subscribe(cb?: (status: string) => void) {
      for (const h of handlers) {
        if (h.type !== 'postgres_changes' || !h.config.table) continue;
        const constraints: any[] = [];
        const m = h.config.filter ? /^([^=]+)=eq\.(.*)$/.exec(h.config.filter.trim()) : null;
        if (m) constraints.push(where(m[1], '==', m[2]));
        const q = query(collection(fs, h.config.table), ...constraints);
        let initial = true;
        const unsub = onSnapshot(q, (snap) => {
          if (initial) { initial = false; return; }
          for (const change of snap.docChanges()) {
            const eventType = change.type === 'added' ? 'INSERT' : change.type === 'modified' ? 'UPDATE' : 'DELETE';
            if (h.config.event && h.config.event !== '*' && h.config.event !== eventType) continue;
            const row = { id: change.doc.id, ...change.doc.data() };
            try {
              h.cb({
                eventType,
                new: eventType === 'DELETE' ? null : row,
                old: eventType === 'DELETE' ? row : null,
                table: h.config.table,
                schema: h.config.schema ?? 'public',
              });
            } catch { /* listener errors must not break the subscription */ }
          }
        });
        unsubscribes.push(unsub);
      }
      if (cb) setTimeout(() => cb('SUBSCRIBED'), 0);
      return channel;
    },
    unsubscribe() {
      for (const u of unsubscribes) { try { u(); } catch { /* noop */ } }
      unsubscribes = [];
      return Promise.resolve('ok');
    },
  };
  return channel;
}

/** Deregisters a Firestore channel's onSnapshot listeners. */
export async function firestoreRemoveChannel(channel: any): Promise<void> {
  if (channel && typeof channel.unsubscribe === 'function') {
    await channel.unsubscribe();
  }
}

export function firestoreStorageSurface(storage: FirebaseStorage) {
  return {
    async listBuckets() {
      // Client SDKs cannot list buckets; the app's single bucket is "files".
      return { data: [{ id: 'files', name: 'files', public: false }], error: null };
    },
    async createBucket(_name: string) {
      return { data: null, error: new Error('Buckets are created in the Firebase Console, not from the client.') };
    },
    from(bucket: string) {
      return {
        upload: async (path: string, file: File | Blob, options?: { contentType?: string }) => {
          try {
            const r = ref(storage, `${bucket}/${path}`);
            await uploadBytes(r, file, { contentType: options?.contentType });
            return { data: { path, fullPath: r.fullPath, id: path }, error: null };
          } catch (err: any) {
            return { data: null, error: { message: err?.message ?? String(err) } };
          }
        },
        getPublicUrl: (path: string) => ({
          // Firebase Storage has no public URLs (bucket is private); callers
          // that need a display URL should use createSignedUrl below.
          data: { publicUrl: `firebase-storage://${bucket}/${path}` },
        }),
        createSignedUrl: async (path: string) => {
          try {
            const url = await getDownloadURL(ref(storage, `${bucket}/${path}`));
            return { data: { signedUrl: url, signedURL: url }, error: null };
          } catch (err: any) {
            return { data: null, error: { message: err?.message ?? String(err) } };
          }
        },
        list: async (prefix?: string) => {
          try {
            const res = await listAll(ref(storage, prefix ? `${bucket}/${prefix}` : bucket));
            return { data: res.items.map((i) => ({ name: i.name, id: i.fullPath })), error: null };
          } catch (err: any) {
            return { data: null, error: { message: err?.message ?? String(err) } };
          }
        },
        remove: async (paths: string[]) => {
          try {
            await Promise.all(paths.map((p) => deleteObject(ref(storage, `${bucket}/${p}`))));
            return { data: paths.map((name) => ({ name })), error: null };
          } catch (err: any) {
            return { data: null, error: { message: err?.message ?? String(err) } };
          }
        },
        download: async (path: string) => {
          try {
            const url = await getDownloadURL(ref(storage, `${bucket}/${path}`));
            const res = await fetch(url);
            return { data: await res.blob(), error: null };
          } catch (err: any) {
            return { data: null, error: { message: err?.message ?? String(err) } };
          }
        },
      };
    },
  };
}
