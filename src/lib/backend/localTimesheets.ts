import type { TimeEntry } from "../database.types";
import { createTimesheetService, currentTimesheetRevision, type TimesheetMember, type TimesheetRecord, type TimesheetStore } from "../timesheets";
import { backendMode } from "./index";
import { LocalQueryBuilder, localAuth } from "./local";
import { verifyWorkspaceRole } from "./workspaceMembership";

const DB_NAME = "flowsync-local-timesheets";
const STORE = "weekly-snapshots";
const REVIEWER_INDEX = "by-workspace-reviewer";

type SavedSheet = TimesheetRecord & { currentReviewerId: string };
type SheetKey = [workspaceId: string, employeeId: string, weekStart: string];

function keyOf(record: Pick<TimesheetRecord, "workspaceId" | "employeeId" | "weekStart">): SheetKey {
  return [record.workspaceId, record.employeeId, record.weekStart];
}

function asRecord(row: SavedSheet): TimesheetRecord {
  const { currentReviewerId: _indexedValue, ...record } = row;
  return record;
}

function openDatabase(factory: IDBFactory | undefined, name: string): Promise<IDBDatabase> {
  if (!factory) return Promise.reject(new Error("Timesheet storage needs IndexedDB in this browser."));
  return new Promise((resolve, reject) => {
    const request = factory.open(name, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: ["workspaceId", "employeeId", "weekStart"] });
      store.createIndex(REVIEWER_INDEX, ["workspaceId", "currentReviewerId"]);
    };
    request.onerror = () => reject(new Error("Could not open local timesheet storage."));
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Close other FlowSync tabs to open timesheet storage."));
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

/** A single real IDB transaction commits the version check and record write. */
async function transact<T>(
  factory: IDBFactory | undefined, name: string, mode: IDBTransactionMode,
  run: (store: IDBObjectStore, saveResult: (value: T) => void) => void,
): Promise<T> {
  const database = await openDatabase(factory, name);
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = database.transaction(STORE, mode);
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(new Error(
        mode === "readwrite"
          ? "Could not save the timesheet. The previous version is unchanged; try again."
          : "Could not read the local timesheet.",
      ));
      try { run(tx.objectStore(STORE), (value) => { result = value; }); } catch {
        tx.abort();
      }
    });
  } finally {
    database.close();
  }
}

async function membership(workspaceId: string, userId: string): Promise<TimesheetMember | null> {
  const { data, error } = await new LocalQueryBuilder("workspace_members")
    .select("*").eq("workspace_id", workspaceId).eq("user_id", userId);
  if (error) throw new Error("Could not verify local workspace membership.");
  // Use the same legacy membership normalization as the local Workspace
  // context. The facade refuses to run in non-local backend mode.
  const verified = verifyWorkspaceRole(data ?? [], workspaceId, userId, true);
  if (!verified || data?.length !== 1) return null;
  return { active: true, role: verified.role, managerId: typeof data[0].manager_id === "string" ? data[0].manager_id : null };
}

async function ownTimeEntries(workspaceId: string, userId: string): Promise<TimeEntry[]> {
  const { data, error } = await new LocalQueryBuilder("time_entries")
    .select("*").eq("workspace_id", workspaceId).eq("user_id", userId);
  if (error) throw new Error("Could not load your local time entries.");
  return (data ?? []).filter((row: TimeEntry & { type?: string }) => row.type !== "sod" && row.type !== "eod");
}

interface LocalTimesheetOptions {
  /** Resolve a trusted local session; the app uses localAuth and never previews roles here. */
  readSessionUser: () => Promise<string | null>;
  factory?: IDBFactory;
  /** Defaults to the single application database; optional for isolated fixtures. */
  databaseName?: string;
  now?: () => Date;
  /** Used only by the isolated, explicitly fictional walkthrough. */
  readMembership?: (workspaceId: string, userId: string) => Promise<TimesheetMember | null>;
  readEntries?: (workspaceId: string, userId: string) => Promise<TimeEntry[]>;
}

type Service = ReturnType<typeof createTimesheetService>;
type SessionAction<T extends keyof Service> = Omit<Parameters<Service[T]>[0], "actorId">;

/**
 * Browser-local pilot only. Public methods never accept an actor ID.
 * IndexedDB is not production authorization or cross-device persistence.
 */
export function createBrowserLocalTimesheets(options: LocalTimesheetOptions) {
  const dbName = options.databaseName ?? DB_NAME;
  const getMember = options.readMembership ?? membership;
  const getEntries = options.readEntries ?? ownTimeEntries;
  async function withSession<T>(
    workspaceId: string, operation: (service: Service, actorId: string) => Promise<T>,
  ): Promise<T> {
    if (backendMode !== "local") throw new Error("Weekly timesheets are not connected to production storage.");
    const actorId = await options.readSessionUser();
    if (!actorId) throw new Error("Sign in to use local timesheets.");

    const store: TimesheetStore = {
      member(ws, userId) {
        return ws === workspaceId ? getMember(ws, userId) : Promise.resolve(null);
      },
      timeEntries(ws, userId) {
        return ws === workspaceId && userId === actorId ? getEntries(ws, userId) : Promise.resolve([]);
      },
      load(ws, employeeId, weekStart) {
        if (ws !== workspaceId) return Promise.resolve(null);
        return transact<TimesheetRecord | null>(options.factory, dbName, "readonly", (table, output) => {
          const read = table.get([ws, employeeId, weekStart]);
          read.onsuccess = () => {
            const row = read.result as SavedSheet | undefined;
            output(row && (row.employeeId === actorId || row.currentReviewerId === actorId) ? asRecord(row) : null);
          };
        });
      },
      listForReviewer(ws, reviewerId) {
        if (ws !== workspaceId || reviewerId !== actorId) return Promise.resolve([]);
        return transact<TimesheetRecord[]>(options.factory, dbName, "readonly", (table, output) => {
          const read = table.index(REVIEWER_INDEX).getAll([ws, reviewerId]);
          read.onsuccess = () => output((read.result as SavedSheet[]).map(asRecord));
        });
      },
      async compareAndSet(record, expected) {
        const revision = currentTimesheetRevision(record);
        const actionBy = revision.decision?.by ?? record.employeeId;
        if (record.workspaceId !== workspaceId || actionBy !== actorId ||
          await options.readSessionUser() !== actorId || !(await getMember(workspaceId, actorId))?.active) {
          throw new Error("The local session changed. Reload before continuing.");
        }
        return transact<boolean>(options.factory, dbName, "readwrite", (table, output) => {
          const key = keyOf(record);
          const read = table.get(key);
          read.onsuccess = () => {
            const found = read.result as SavedSheet | undefined;
            if ((found?.writeVersion ?? null) !== expected) {
              output(false);
              return;
            }
            try {
              table.put({ ...record, currentReviewerId: revision.reviewerId } satisfies SavedSheet);
              output(true);
            } catch { table.transaction.abort(); }
          };
        });
      },
    };
    const result = await operation(createTimesheetService(store, options.now), actorId);
    if (await options.readSessionUser() !== actorId) throw new Error("The local session changed. Reload before continuing.");
    return result;
  }

  return {
    preview: (input: SessionAction<"preview">) =>
      withSession(input.workspaceId, (service, actorId) => service.preview({ ...input, actorId })),
    submit: (input: SessionAction<"submit">) =>
      withSession(input.workspaceId, (service, actorId) => service.submit({ ...input, actorId })),
    get: (input: SessionAction<"get">) =>
      withSession(input.workspaceId, (service, actorId) => service.get({ ...input, actorId })),
    pendingFor: (input: SessionAction<"pendingFor">) =>
      withSession(input.workspaceId, (service, actorId) => service.pendingFor({ ...input, actorId })),
    decide: (input: SessionAction<"decide">) =>
      withSession(input.workspaceId, (service, actorId) => service.decide({ ...input, actorId })),
  };
}

export const browserLocalTimesheets = createBrowserLocalTimesheets({
  factory: typeof indexedDB === "undefined" ? undefined : indexedDB,
  readSessionUser: async () => (await localAuth.getUser()).data.user?.id ?? null,
});
