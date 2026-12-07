import { beforeEach, describe, expect, it, vi } from "vitest";
import { localProjectFinance, parseFinanceMinor } from "./localProjectFinance";
import { DEMO_USER } from "./localData";

const key = "flowsync_local_db_v1";
const target = { actorId: DEMO_USER.id, workspaceId: "a", projectId: "one" };
const other = { ...target, projectId: "two" };
const alternate = { ...target, workspaceId: "b", projectId: "three" };
const input = { currency: "PKR", kind: "income" as const, amount: "1250.50", date: "2026-02-28", description: "Sample milestone" };
const change = (fn: (tables: Record<string, unknown[]>) => void) => {
  const tables = JSON.parse(localStorage.getItem(key)!);
  fn(tables);
  localStorage.setItem(key, JSON.stringify(tables));
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.setItem(key, JSON.stringify({
    workspaces: [{ id: "a" }, { id: "b" }],
    workspace_members: [
      { workspace_id: "a", user_id: DEMO_USER.id, role: "Owner", status: "Active" },
      { workspace_id: "b", user_id: DEMO_USER.id, role: "Admin", status: "Active" },
    ],
    projects: [{ id: "one", workspace_id: "a" }, { id: "two", workspace_id: "a" }, { id: "three", workspace_id: "b" }],
  }));
});

describe("browser-only Project Finances", () => {
  it("records minor units and prevents cross-project or cross-workspace entries and voids", () => {
    localProjectFinance.add(target, input);
    const record = localProjectFinance.read(target).entries[0];
    expect(record).toMatchObject({ amountMinor: 125050, workspaceId: "a", projectId: "one", description: input.description });
    expect(localProjectFinance.read(other)).toMatchObject({ currency: "PKR", entries: [] });
    expect(localProjectFinance.read(alternate)).toMatchObject({ currency: undefined, entries: [] });
    expect(() => localProjectFinance.void(other, record.id, "wrong project")).toThrow("no longer available");
    expect(() => localProjectFinance.read({ ...target, workspaceId: "b" })).toThrow("not available");
    expect(() => localProjectFinance.read({ ...target, actorId: "someone else" })).toThrow("not available");
  });

  it("locks currency across projects in a workspace while allowing a different workspace choice", () => {
    localProjectFinance.add(target, input);
    expect(() => localProjectFinance.add(other, { ...input, currency: "USD" })).toThrow("workspace ledger currency");
    localProjectFinance.add(alternate, { ...input, currency: "JPY", amount: "50" });
    expect(localProjectFinance.read(alternate)).toMatchObject({ currency: "JPY", entries: [{ amountMinor: 50 }] });
  });

  it("denies lower demo previews and never lets a preview elevate the stored role", () => {
    const previewKey = "flowsync.demo.role.a";
    for (const role of ["Manager", "Team Lead", "Member", "Client"]) {
      sessionStorage.setItem(previewKey, role);
      expect(() => localProjectFinance.read(target)).toThrow("not available");
      expect(() => localProjectFinance.add(target, input)).toThrow("not available");
    }
    change(tables => { tables.workspace_members[0] = { workspace_id: "a", user_id: DEMO_USER.id, role: "Member", status: "Active" }; });
    sessionStorage.setItem(previewKey, "Owner");
    expect(() => localProjectFinance.read(target)).toThrow("not available");
  });

  it("preserves the original entry and void reason and blocks a second void", () => {
    localProjectFinance.add(target, input);
    const entry = localProjectFinance.read(target).entries[0];
    localProjectFinance.void(target, entry.id, " duplicate ");
    expect(localProjectFinance.read(target).entries).toEqual([{ ...entry, voided: { at: expect.any(String), by: DEMO_USER.id, reason: "duplicate" } }]);
    expect(() => localProjectFinance.void(target, entry.id, "again")).toThrow();
  });

  it("leaves archived history visible but rejects additions and corrections", () => {
    localProjectFinance.add(target, input);
    const entry = localProjectFinance.read(target).entries[0];
    change(tables => { tables.projects[0] = { id: "one", workspace_id: "a", is_archived: true }; });
    expect(localProjectFinance.read(target)).toMatchObject({ archived: true, entries: [entry] });
    expect(() => localProjectFinance.add(target, input)).toThrow("read-only");
    expect(() => localProjectFinance.void(target, entry.id, "cannot change")).toThrow("read-only");
  });

  it("rejects unsupported values instead of rounding or choosing defaults", () => {
    for (const amount of ["0", "-1", "1e2", "1,000", "1.999", "99000000000", ""]) {
      expect(() => parseFinanceMinor(amount, "PKR")).toThrow();
    }
    expect(() => parseFinanceMinor("10.5", "JPY")).toThrow();
    expect(parseFinanceMinor("20.059", "KWD")).toBe(20059);
    expect(() => localProjectFinance.add(target, { ...input, currency: "" })).toThrow();
    expect(() => localProjectFinance.add(target, { ...input, date: "2026-02-29" })).toThrow("transaction date");
    expect(() => localProjectFinance.add(target, { ...input, description: "   " })).toThrow("description");
    expect(localProjectFinance.read(target).entries).toEqual([]);
  });

  it("does not present an unsuccessful persistence attempt as a successful write", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage full", "QuotaExceededError");
    });
    try {
      expect(() => localProjectFinance.add(target, input)).toThrow("was not saved");
      expect(localProjectFinance.read(target).entries).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});
