/**
 * Backend interface — the ONLY data-layer entry point for the app.
 *
 * Platform: Google Cloud (Firebase) — Firestore + Firebase Storage +
 * Cloud Functions. This module selects the implementation:
 *
 *   VITE_BACKEND_MODE=firebase + VITE_FIREBASE_* set → Firestore backend
 *   otherwise                                        → LOCAL demo fallback
 *
 * The local fallback (local.ts + localData.ts) exists so the app stays
 * runnable with the demo user until the user creates a Firebase project.
 * It is loudly flagged here and in the console, and stores data only in
 * the browser. It is NOT a silent mock: `backendMode` is exported so the
 * UI can surface the state, and the mode is printed on boot.
 *
 * Everything above this layer (src/lib/db.ts repositories, pages,
 * contexts) talks to `db` only — from(table) query builders, auth,
 * storage, channels — and never imports a vendor SDK directly.
 */
import { hostedDb, isFirebaseConfigured, saveHostedWorkspaceGeneral, readHostedPayrollAccountId, createHostedPayrollDraft, finaliseHostedPayroll } from '@/lib/backend/hostedAdapter';
import { isPagesDemo } from '../appRouting';
import { LocalQueryBuilder, localAuth, localChannel, localRemoveChannel, localStorageSurface, createLocalDemoEmployee, saveLocalTaskPlanning, saveLocalWorkspaceGeneral, createLocalPayrollDraft, finaliseLocalPayroll, saveLocalBillingPlanChange } from './local';

export type BackendMode = 'firebase' | 'local';

const requestedMode = (import.meta.env.VITE_BACKEND_MODE as string | undefined) ?? 'auto';

export const backendMode: BackendMode =
  !isPagesDemo && (requestedMode === 'firebase' || requestedMode === 'auto') && isFirebaseConfigured && hostedDb
    ? 'firebase'
    : 'local';

if (backendMode === 'local') {
  console.warn(
    '[Flow-sync] Backend mode: LOCAL DEMO. ' +
      'Data is stored in this browser only and auth is the demo user. ' +
      'Set VITE_FIREBASE_* and VITE_BACKEND_MODE=firebase (see .env.example) to use Google Cloud.',
  );
} else {
  console.info('[Flow-sync] Backend mode: Firebase (Google Cloud).');
}

export const db: any =
  backendMode === 'firebase' && hostedDb
    ? hostedDb
    : {
        auth: localAuth,
        from: (table: string) => new LocalQueryBuilder(table),
        channel: localChannel,
        removeChannel: async (channel: any) => localRemoveChannel(channel),
        storage: localStorageSurface,
      };

export { isFirebaseConfigured };


/** Resolve only after the workspace settings are persisted. */
export async function saveWorkspaceGeneral(workspaceId: string, actorId: string, values: import("./workspaceGeneral").WorkspaceGeneralValues) {
  if (backendMode === "local") return saveLocalWorkspaceGeneral(workspaceId, actorId, values);
  return saveHostedWorkspaceGeneral(workspaceId, actorId, values);
}


/** Real Firebase identity, never the prototype adapter's demo account. */
export async function getHostedPayrollAccountId(): Promise<string | null> {
  return backendMode === "firebase" ? readHostedPayrollAccountId() : null;
}

/** Hosted support is deliberately not enabled without verified persistence. */
export function saveTaskPlanning(target: Parameters<typeof saveLocalTaskPlanning>[0], start: string | null, estimate: string) {
  if (backendMode !== "local") throw new Error("Planning is available only in the local demo.");
  return saveLocalTaskPlanning(target, start, estimate);
}


export function createPayrollDraft(run: import("./payrollWrites").PayrollRow, items: import("./payrollWrites").PayrollRow[]) {
  if (backendMode === "local") return createLocalPayrollDraft(run, items);
  return createHostedPayrollDraft(run, items);
}

export function finalisePayroll(runId: string, itemIds: string[], build: import("./payrollWrites").FinalisePayroll) {
  if (backendMode === "local") return finaliseLocalPayroll(runId, itemIds, build);
  return finaliseHostedPayroll(runId, itemIds, build);
}


export function saveDemoBillingPlanChange(...args: Parameters<typeof saveLocalBillingPlanChange>) {
  if (backendMode !== "local") throw new Error("Billing is read-only in hosted workspaces.");
  return saveLocalBillingPlanChange(...args);
}

/** This rollout never calls hosted identity, HR or invitation services. */
export function addDemoEmployee(workspaceId: string, actorId: string, name: string) {
  if (backendMode !== "local") throw new Error("Adding a payroll-only employee is available in the local demo.");
  return createLocalDemoEmployee(workspaceId, actorId, name);
}
