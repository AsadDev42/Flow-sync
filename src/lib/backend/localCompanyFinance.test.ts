import { beforeEach, describe, expect, it, vi } from "vitest";
import { localCompanyFinance } from "./localCompanyFinance";
import { DEMO_USER } from "./localData";

const key = "flowsync_local_db_v1";
const target = { actorId: DEMO_USER.id, workspaceId: "one" };
const second = { ...target, workspaceId: "two" };
const input = { title: "Sample printer paper", date: "2026-12-07", amount: "14.21", currency: "USD", category: "Office supplies" };
const patch = (fn: (db: any) => void) => { const db = JSON.parse(localStorage.getItem(key)!); fn(db); localStorage.setItem(key, JSON.stringify(db)); };
const preview = (role: string) => sessionStorage.setItem("flowsync.demo.role.one", role);

beforeEach(() => {
  sessionStorage.clear();
  localStorage.setItem(key, JSON.stringify({
    workspaces: [{ id: "one" }, { id: "two" }], workspace_members: [
      { workspace_id: "one", user_id: DEMO_USER.id, role: "Owner", status: "Active" },
      { workspace_id: "two", user_id: DEMO_USER.id, role: "Admin", status: "Active" },
    ],
  }));
});

describe("browser-local company finance", () => {
  it("saves amount in integer minor units, per workspace and per currency", () => {
    const usd = localCompanyFinance.submit(target, input);
    const pkr = localCompanyFinance.submit(target, { ...input, currency: "PKR", amount: "2000.05" });
    localCompanyFinance.submit(second, { ...input, currency: "JPY", amount: "502" });
    expect(usd.amountMinor).toBe(1421);
    expect(pkr.amountMinor).toBe(200005);
    expect(localCompanyFinance.expenses(target).entries).toHaveLength(2);
    expect(localCompanyFinance.expenses(second).entries).toHaveLength(1);
    expect(localCompanyFinance.overview(target).categories).toEqual([
      { category: input.category, currency: "PKR", submitted: 200005, approved: 0, paid: 0 },
      { category: input.category, currency: "USD", submitted: 1421, approved: 0, paid: 0 },
    ]);
  });

  it("blocks invalid inputs rather than rounding expense entries", () => {
    for (const invalid of [
      { amount: "0" }, { amount: "-1" }, { amount: "1e2" }, { amount: "2.123" }, { amount: "1,000.09" },
      { amount: "1.22", currency: "JPY" }, { currency: "UNKNOWN" }, { date: "2026-02-29" }, { category: "" }, { title: "   " },
    ]) expect(() => localCompanyFinance.submit(target, { ...input, ...invalid })).toThrow();
    expect(localCompanyFinance.expenses(target).entries).toEqual([]);
  });

  it("enforces state transitions, records paying without affecting the original expense, and records rejection", () => {
    const original = localCompanyFinance.submit(target, input);
    const other = localCompanyFinance.submit(target, { ...input, amount: "50.00" });
    expect(() => localCompanyFinance.transition(target, original.id, "recordPaid")).toThrow("required state");
    expect(() => localCompanyFinance.transition(second, original.id, "approve")).toThrow("unavailable");
    const approved = localCompanyFinance.transition(target, original.id, "approve");
    expect(approved).toMatchObject({ ...original, status: "approved", reviewed: { by: target.actorId } });
    const paid = localCompanyFinance.transition(target, approved.id, "recordPaid");
    expect(paid).toMatchObject({ ...approved, status: "paid", paid: { by: target.actorId } });
    expect(() => localCompanyFinance.transition(target, paid.id, "recordPaid")).toThrow("required state");
    expect(() => localCompanyFinance.transition(target, other.id, "reject", "   ")).toThrow("reason");
    expect(localCompanyFinance.transition(target, other.id, "reject", "Sample duplicate").reviewed?.reason).toBe("Sample duplicate");
    expect(localCompanyFinance.overview(target).categories[0]).toMatchObject({ paid: 1421, submitted: 0 });
  });

  it("displays only own entries to employees; rejects Client and privilege escalation via preview", () => {
    const mine = localCompanyFinance.submit(target, input);
    patch(db => { db.company_expenses.push({ ...mine, id: "other", submittedBy: "other" }); });
    expect(localCompanyFinance.expenses(target).entries).toHaveLength(2);
    preview("Member");
    expect(localCompanyFinance.expenses(target)).toEqual({ reviewer: false, entries: [mine] });
    expect(() => localCompanyFinance.overview(target)).toThrow("not available");
    expect(() => localCompanyFinance.transition(target, mine.id, "approve")).toThrow("not available");
    preview("Owner");
    patch(db => { db.workspace_members[0].role = "Member"; });
    expect(localCompanyFinance.expenses(target).reviewer).toBe(false);
    expect(() => localCompanyFinance.overview(target)).toThrow("not available");
    preview("Client");
    expect(() => localCompanyFinance.expenses(target)).toThrow("not available");
    expect(() => localCompanyFinance.submit(target, input)).toThrow("not available");
    sessionStorage.clear();
    patch(db => { db.workspace_members[0].status = "Suspended"; });
    expect(() => localCompanyFinance.expenses(target)).toThrow("not available");
    expect(() => localCompanyFinance.expenses({ ...target, actorId: "other" })).toThrow("not available");
  });

  it("taxes no guessed data: reads finalised and paid payroll items by currency, and flags incomplete/invalid runs", () => {
    patch(db => {
      db.payroll_runs = [
        { id: "run-a", workspace_id: "one", status: "finalised", headcount: 2, total_net: 999999 },
        { id: "run-b", workspace_id: "one", status: "paid", headcount: 1 },
        { id: "draft", workspace_id: "one", status: "draft", headcount: 1 },
        { id: "bad", workspace_id: "one", status: "finalised", headcount: 2 },
        { id: "out", workspace_id: "two", status: "finalised", headcount: 1 },
      ];
      const item = { workspace_id: "one", payroll_run_id: "run-a" };
      db.payroll_items = [
        { ...item, id: "a", user_id: "x", net: 100.21, currency: "USD" },
        { ...item, id: "b", user_id: "y", net: 200.42, currency: "PKR" },
        { ...item, id: "c", user_id: "x", net: 50.09, currency: "USD", payroll_run_id: "run-b" },
        { ...item, id: "d", user_id: "x", net: 150.09, currency: "USD", payroll_run_id: "draft" },
        { ...item, id: "e", user_id: "x", net: 500.53, currency: "USD", payroll_run_id: "bad" },
        { ...item, id: "f", workspace_id: "two", user_id: "y", net: 600.32, currency: "USD", payroll_run_id: "out" },
      ];
    });
    expect(localCompanyFinance.overview(target).payroll).toEqual({ runs: 3, skipped: 1, totals: [["PKR", 20042], ["USD", 15030]] });
  });

  it("reports storage failure without rewriting the prior ledger", () => {
    const mock = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new DOMException("full", "QuotaExceededError"); });
    try {
      expect(() => localCompanyFinance.submit(target, input)).toThrow("not saved");
      expect(localCompanyFinance.expenses(target).entries).toEqual([]);
    } finally { mock.mockRestore(); }
  });
});
