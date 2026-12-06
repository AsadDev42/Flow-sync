"""Verify real browser-local IndexedDB timesheet transactions, without an app UI."""
import argparse
import os
from pathlib import Path
import socket
import subprocess
from urllib.request import urlopen
import time

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = r"""
async () => {
  const { createBrowserLocalTimesheets } = await import("/src/lib/backend/localTimesheets.ts");
  const { LocalQueryBuilder } = await import("/src/lib/backend/local.ts");
  const ws = "sample_timesheet_team", outside = "sample_separate_team";
  const employeeId = "sample_employee_1", reviewerId = "sample_manager_1";
  const databaseName = "flowsync-timesheet-browser-fixture";
  const weekStart = "2026-11-30", timeZone = "Asia/Karachi";
  const now = () => new Date("2026-12-08T12:00:00.000Z");
  const employeeScope = { workspaceId: ws, weekStart, timeZone };
  const reviewerScope = { workspaceId: ws, employeeId, weekStart };
  const as = id => createBrowserLocalTimesheets({
    factory: indexedDB, databaseName, now, readSessionUser: async () => id,
  });
  const check = (yes, why) => { if (!yes) throw new Error(why); };
  return { ws, outside, employeeId, reviewerId, as, check, employeeScope, reviewerScope, LocalQueryBuilder };
}
"""

WRITE = r"""
async (f) => {
  const { ws, outside, employeeId, reviewerId, as, check, employeeScope, LocalQueryBuilder } = await eval(f)();
  await new LocalQueryBuilder("workspace_members").insert([
    { workspace_id: ws, user_id: employeeId, status: "Active", role: "Member", manager_id: reviewerId },
    { workspace_id: ws, user_id: reviewerId, status: "Active", role: "Manager" },
    { workspace_id: outside, user_id: reviewerId, status: "Active", role: "Manager" },
  ]);
  await new LocalQueryBuilder("time_entries").insert([
    { id: "sample_entry_1", workspace_id: ws, user_id: employeeId, description: "Fictional first draft",
      start_time: "2026-11-30T04:00:00.000Z", end_time: "2026-11-30T05:00:00.000Z", paused_seconds: 600 },
    { id: "sample_outside_entry", workspace_id: outside, user_id: employeeId, description: "Do not copy",
      start_time: "2026-11-30T04:00:00.000Z", end_time: "2026-11-30T06:00:00.000Z" },
  ]);
  const writes = await Promise.allSettled([as(employeeId).submit(employeeScope), as(employeeId).submit(employeeScope)]);
  check(writes.filter(x => x.status === "fulfilled").length === 1, "CAS must allow just one submit");
  const approvedBy = await as(reviewerId).pendingFor({ workspaceId: ws });
  check(approvedBy.length === 1 && approvedBy[0].revisions[0].totalSeconds === 3000, "reviewer must see exact recorded duration");
  check(approvedBy[0].revisions[0].entries.length === 1, "unrelated time must not be included");
}
"""

REVIEW = r"""
async (f) => {
  const { ws, outside, employeeId, reviewerId, as, check, employeeScope, reviewerScope, LocalQueryBuilder } = await eval(f)();
  const employee = as(employeeId), reviewer = as(reviewerId);
  const before = await employee.get(reviewerScope);
  check(before.writeVersion === 1 && before.revisions[0].entries[0].description === "Fictional first draft", "submit must survive real reload");
  check((await reviewer.pendingFor({ workspaceId: outside })).length === 0, "wrong workspace must not see a review");
  check(await reviewer.get({ ...reviewerScope, workspaceId: outside }) === null, "cannot fetch another workspace");
  const actorOverride = await Promise.allSettled([employee.pendingFor({ workspaceId: ws, actorId: reviewerId })]);
  check(actorOverride[0].status === "rejected", "an employee input must not override its authenticated session");
  // An interrupted local IDB write: abort the real write transaction before commit.
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    const request = put.apply(this, args);
    if (this.name === "weekly-snapshots") this.transaction.abort();
    return request;
  };
  try {
    const interrupted = await Promise.allSettled([
      reviewer.decide({ ...reviewerScope, revision: 1, decision: "returned", reason: "Clarify sample handoff." }),
    ]);
    check(interrupted[0].status === "rejected" && /previous version is unchanged/.test(String(interrupted[0].reason)),
      "aborted decision must surface a retryable failure");
  } finally { IDBObjectStore.prototype.put = put; }
  const after = await reviewer.get(reviewerScope);
  check(after.writeVersion === 1 && after.revisions[0].decision === null, "aborted transaction must not change the record");
  const returned = await reviewer.decide({ ...reviewerScope, revision: 1, decision: "returned", reason: "Clarify sample handoff." });
  check(returned.revisions[0].decision.reason === "Clarify sample handoff.", "return reason must be persisted");
  await new LocalQueryBuilder("time_entries").update({ description: "Fictional second draft" }).eq("id", "sample_entry_1");
  const resubmitted = await employee.submit(employeeScope);
  check(resubmitted.revisions.length === 2 && resubmitted.revisions[0].entries[0].description === "Fictional first draft",
    "revised submission must keep original snapshot");
  const decisions = await Promise.allSettled([
    reviewer.decide({ ...reviewerScope, revision: 1, decision: "approved" }),
    reviewer.decide({ ...reviewerScope, revision: 2, decision: "approved" }),
  ]);
  check(decisions[0].status === "rejected" && decisions[1].status === "fulfilled", "stale revision must not be approved");
}
"""

CHECK = r"""
async (f) => {
  const { ws, employeeId, reviewerId, as, check, reviewerScope } = await eval(f)();
  const final = await as(employeeId).get(reviewerScope);
  check(final.revisions[0].decision.status === "returned" && final.revisions[1].decision.status === "approved",
    "both decisions must survive reload");
  check(final.revisions[0].entries[0].description === "Fictional first draft" &&
    final.revisions[1].entries[0].description === "Fictional second draft", "snapshots must remain distinct");
  check((await as(reviewerId).pendingFor({ workspaceId: ws })).length === 0, "approved item should leave the pending queue");
  check(typeof globalThis.indexedDB.open === "function", "test requires actual browser IndexedDB");
}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with socket.socket() as port_socket:
        port_socket.bind(("127.0.0.1", 0))
        port = port_socket.getsockname()[1]
    env = dict(os.environ, VITE_BACKEND_MODE="local", VITE_PAGES_DEMO="true")
    host = f"http://127.0.0.1:{port}/"
    server = subprocess.Popen(
        ["npm", "run", "dev", "--", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
        cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        for _ in range(80):
            try:
                with urlopen(host, timeout=1):
                    break
            except OSError:
                if server.poll() is not None:
                    raise RuntimeError("Could not launch the local dev fixture")
                time.sleep(0.15)
        else:
            raise RuntimeError("Timed out waiting for the local dev fixture")
        with sync_playwright() as play:
            with play.chromium.launch(executable_path=args.chromium) as browser:
                page = browser.new_page()
                page.goto(host + "?timesheet-repository-fixture", wait_until="domcontentloaded")
                page.evaluate(WRITE, FIXTURE)
                page.reload(wait_until="domcontentloaded")
                page.evaluate(REVIEW, FIXTURE)
                page.reload(wait_until="domcontentloaded")
                page.evaluate(CHECK, FIXTURE)
                print("Chromium IndexedDB: CAS, scoped reviewer, abort/retry, revised snapshots, and persistence across reloads passed.")
    finally:
        server.terminate()
        try:
            server.wait(timeout=4)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait(timeout=4)


if __name__ == "__main__":
    main()
