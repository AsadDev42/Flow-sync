// Public demo builds never load the hosted adapter.
export const hostedDb = null;
export const isFirebaseConfigured = false;
function unavailable(): never {
  throw new Error("Hosted storage is not available in the public demo.");
}
export const saveHostedWorkspaceGeneral = unavailable;
export const createHostedPayrollDraft = unavailable;
export const finaliseHostedPayroll = unavailable;
export const readHostedPayrollAccountId = async () => null;
