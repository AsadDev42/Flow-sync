// Run only against disposable Firebase emulators, never a deployed project.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createRequire } = require("node:module");
const { test } = require("node:test");
const root = resolve(__dirname, "../..");
const resolveTool = process.env.FLOW_RULES_TEST_TOOLING
  ? createRequire(resolve(process.env.FLOW_RULES_TEST_TOOLING, "package.json")) : require;

const emulator = (name) => {
  const configured = process.env[name] || "";
  const match = /^(localhost|127\.0\.0\.1):(\d+)$/.exec(configured);
  assert.ok(match, "Use localhost Firebase emulators only.");
  return { host: match[1], port: Number(match[2]) };
};

test("synthetic account permissions preserve privacy before a hosted pilot", async () => {
  const firestore = emulator("FIRESTORE_EMULATOR_HOST");
  const storage = emulator("FIREBASE_STORAGE_EMULATOR_HOST");
  const { initializeTestEnvironment, assertFails, assertSucceeds } = resolveTool("@firebase/rules-unit-testing");
  const { doc, getDoc, setDoc, updateDoc } = resolveTool("firebase/firestore");
  const { ref, uploadBytes } = resolveTool("firebase/storage");
  const env = await initializeTestEnvironment({
    projectId: "demo-flowsync-security",
    firestore: { ...firestore, rules: readFileSync(resolve(root, "firestore.rules"), "utf8") },
    storage: { ...storage, rules: readFileSync(resolve(root, "storage.rules"), "utf8") },
  });
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async admin => {
      const db = admin.firestore();
      for (const [path, record] of Object.entries({
        "profiles/synthetic-owner": { organization_ids: ["demo-org"], name: "Owner" },
        "profiles/synthetic-peer": { organization_ids: ["demo-org"], name: "Peer" },
        "organizations/demo-org": { created_by: "synthetic-owner" },
        "organization_members/synthetic-owner_demo-org": { user_id: "synthetic-owner", organization_id: "demo-org", role: "Owner" },
        "organization_members/synthetic-peer_demo-org": { user_id: "synthetic-peer", organization_id: "demo-org", role: "Member" },
        "workspaces/demo-work": { organization_id: "demo-org", created_by: "synthetic-owner", name: "QA Workspace" },
        "leave_requests/demo-leave": { user_id: "synthetic-owner", workspace_id: "demo-work", status: "approved", reason: "Fictional private note" },
        "billing_invoices/demo-invoice": { workspace_id: "demo-work", total: 100, status: "paid" },
      })) await setDoc(doc(db, path), record);
    });

    const owner = env.authenticatedContext("synthetic-owner");
    const peer = env.authenticatedContext("synthetic-peer");
    const peerDb = peer.firestore(), ownerDb = owner.firestore();
    await assertSucceeds(updateDoc(doc(peerDb, "profiles/synthetic-peer"), { name: "New name" }));
    await assertFails(updateDoc(doc(peerDb, "profiles/synthetic-peer"), { organization_ids: ["different-org"] }));
    await assertFails(updateDoc(doc(ownerDb, "organization_members/synthetic-peer_demo-org"), { role: "Admin" }));
    await assertSucceeds(getDoc(doc(ownerDb, "leave_requests/demo-leave")));
    await assertFails(getDoc(doc(peerDb, "leave_requests/demo-leave")));
    await assertSucceeds(getDoc(doc(ownerDb, "billing_invoices/demo-invoice")));
    await assertFails(updateDoc(doc(ownerDb, "billing_invoices/demo-invoice"), { total: 200 }));
    await assertSucceeds(uploadBytes(ref(peer.storage(), "users/synthetic-peer/test.txt"), new TextEncoder().encode("fictional")));
    await assertFails(uploadBytes(ref(peer.storage(), "workspaces/demo-work/files/test.txt"), new TextEncoder().encode("fictional")));
  } finally {
    await env.cleanup();
  }
});
