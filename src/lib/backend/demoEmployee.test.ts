import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalDemoEmployee } from "./local";
import { DEMO_USER } from "./localData";
import { verifyWorkspaceRole } from "./workspaceMembership";

const actor = DEMO_USER.id;
const store = "flowsync_local_db_v1";
const target = "demo-finance";
const alternate = "demo-alternate";

function setWorkspaceMembership(role = "Owner", status = "Active") {
  localStorage.setItem(store, JSON.stringify({
    workspaces: [{ id: target }, { id: alternate }],
    profiles: [{ id: actor, name: "Demo Admin" }],
    workspace_members: [
      { workspace_id: target, user_id: actor, role, status },
      { workspace_id: alternate, user_id: actor, role: "Member", status: "Active" },
    ],
    workspace_invites: [],
    pay_profiles: [],
  }));
}
const snapshot = () => JSON.parse(localStorage.getItem(store)!);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setWorkspaceMembership();
});
afterEach(() => vi.restoreAllMocks());

describe("browser-local payroll-only employee creation", () => {
  it("writes one profile and one active roster link together without granting a role", () => {
    const save = vi.spyOn(Storage.prototype, "setItem");
    const result = createLocalDemoEmployee(target, actor, "  Alice   Sample  ");
    expect(save).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ name: "Alice Sample", role: "Employee", status: "Active" });
    const tables = snapshot();
    expect(tables.profiles.filter(row => row.id === result.id)).toEqual([{ id: result.id, name: result.name, employee_record: true }]);
    expect(tables.workspace_members.filter(row => row.user_id === result.id)).toMatchObject([
      { workspace_id: target, role: "Employee", status: "Active" },
    ]);
    expect(verifyWorkspaceRole(tables.workspace_members, target, result.id, true)).toBeNull();
    expect(tables.workspace_invites).toEqual([]);
    expect(tables.pay_profiles).toEqual([]);
  });

  it("rejects wrong identity, wrong workspace, non-active membership and role escalation", () => {
    const attempt = (workspace = target, user = actor) => createLocalDemoEmployee(workspace, user, "Bob Sample");
    expect(() => attempt(target, "different-identity")).toThrow();
    expect(() => attempt(alternate)).toThrow();
    expect(() => attempt("missing")).toThrow();
    setWorkspaceMembership("Admin", "Suspended");
    expect(() => attempt()).toThrow();
    setWorkspaceMembership("Admin", "Invited");
    expect(() => attempt()).toThrow();
    setWorkspaceMembership("Admin", "Pending");
    expect(() => attempt()).toThrow();
    setWorkspaceMembership("Client", "Active");
    sessionStorage.setItem(`flowsync.demo.role.${target}`, "Super Admin");
    expect(() => attempt()).toThrow();
    setWorkspaceMembership("Owner", "Active");
    sessionStorage.setItem(`flowsync.demo.role.${target}`, "Member");
    expect(() => attempt()).toThrow();
    expect(snapshot().profiles).toHaveLength(1);
  });

  it("rejects duplicate names and invalid text without mutating storage", () => {
    createLocalDemoEmployee(target, actor, "Alice Sample");
    const before = localStorage.getItem(store);
    expect(() => createLocalDemoEmployee(target, actor, " aLiCE sample ")).toThrow("already uses this name");
    expect(() => createLocalDemoEmployee(target, actor, "alice@example.com")).toThrow("fictional employee name");
    expect(localStorage.getItem(store)).toBe(before);
  });

  it("does not report success or leave one of the two rows if quota rejects the write", () => {
    const before = localStorage.getItem(store);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new DOMException("Quota", "QuotaExceededError"); });
    expect(() => createLocalDemoEmployee(target, actor, "Jamie Sample")).toThrow("Quota");
    expect(localStorage.getItem(store)).toBe(before);
  });
});
