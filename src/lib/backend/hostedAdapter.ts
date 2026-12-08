import { firestore, firebaseAuth, firebaseStorage, isFirebaseConfigured } from "../firebase";
import { FirestoreQueryBuilder, firestoreStorageSurface, firestoreChannel, firestoreRemoveChannel, saveFirestoreWorkspaceGeneral, createFirestorePayrollDraft, finaliseFirestorePayroll } from "./firestore";
import { localAuth } from "./local";
import type { WorkspaceGeneralValues } from "./workspaceGeneral";
import type { FinalisePayroll, PayrollRow } from "./payrollWrites";

export { isFirebaseConfigured };
export const hostedDb = firestore ? {
  // Hosted sign-in is not enabled for this prototype.
  auth: localAuth,
  from: (table: string) => new FirestoreQueryBuilder(firestore, table),
  channel: (name: string) => firestoreChannel(firestore, name),
  removeChannel: firestoreRemoveChannel,
  storage: firestoreStorageSurface(firebaseStorage!),
} : null;

export async function saveHostedWorkspaceGeneral(workspaceId: string, actorId: string, values: WorkspaceGeneralValues) {
  if (!firestore || firebaseAuth?.currentUser?.uid !== actorId) {
    throw new Error("Workspace settings can only be saved with a verified session.");
  }
  return saveFirestoreWorkspaceGeneral(firestore, workspaceId, values);
}

export async function readHostedPayrollAccountId(): Promise<string | null> {
  if (!firebaseAuth) return null;
  await firebaseAuth.authStateReady();
  const account = firebaseAuth.currentUser;
  return account?.emailVerified ? account.uid : null;
}

export function createHostedPayrollDraft(run: PayrollRow, items: PayrollRow[]) {
  if (!firestore) throw new Error("Payroll storage is not configured.");
  return createFirestorePayrollDraft(firestore, run, items);
}

export function finaliseHostedPayroll(runId: string, itemIds: string[], build: FinalisePayroll) {
  if (!firestore) throw new Error("Payroll storage is not configured.");
  return finaliseFirestorePayroll(firestore, runId, itemIds, build);
}
