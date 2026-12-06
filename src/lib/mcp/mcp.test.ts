import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NodeFlowsyncStore } from "../../../mcp/store";
import { executeFlowsyncTool, FLOWSYNC_MCP_TOOLS } from "./tools";
import { createDefaultMcpConfig, type McpAuditEntry } from "./types";

describe("Flow-sync MCP tool suite", () => {
  let tmpDir: string;
  let store: NodeFlowsyncStore;
  let audits: McpAuditEntry[];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowsync-mcp-test-"));
    store = new NodeFlowsyncStore(tmpDir);
    audits = [];
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("registers unique tool names across all platform modules", () => {
    const names = FLOWSYNC_MCP_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(FLOWSYNC_MCP_TOOLS.length).toBeGreaterThanOrEqual(45);
  });

  it("executes full CRUD flows across projects, tasks, channels, calendar, reminders, and SOPs", async () => {
    const config = createDefaultMcpConfig();
    const run = (tool: string, args: Record<string, unknown> = {}) =>
      executeFlowsyncTool(tool, args, {
        client: store,
        config,
        onAudit: (a) => audits.push(a),
      });

    // 1. Overview
    const overview = await run("get_workspace_overview");
    expect(overview.ok).toBe(true);
    expect(overview.data.counts.projects).toBeGreaterThanOrEqual(4);

    // 2. Create project -> creates default Kanban columns
    const proj = await run("create_project", { name: "MCP QA Project", status: "Active" });
    expect(proj.ok).toBe(true);
    const cols = await run("list_kanban_columns", { project_id: proj.data.id });
    expect(cols.ok).toBe(true);
    expect(cols.data).toHaveLength(4);

    // 3. Create & move task + add subtask + comment
    const task = await run("create_task", { project_id: proj.data.id, title: "Verify MCP end-to-end", priority: "Urgent" });
    expect(task.ok).toBe(true);
    const moved = await run("move_task", { task_id: task.data.id, status: "Done", position: 0 });
    expect(moved.ok).toBe(true);
    expect(moved.data.status).toBe("Done");

    const sub = await run("create_subtask", { task_id: task.data.id, title: "Run Vitest" });
    expect(sub.ok).toBe(true);
    expect(sub.data).toMatchObject({ completed: false, is_completed: false, is_done: false });
    const updatedSub = await run("update_subtask", { subtask_id: sub.data.id, is_completed: true });
    expect(updatedSub.ok).toBe(true);
    expect(updatedSub.data).toMatchObject({ completed: true, is_completed: true, is_done: true });
    const comment = await run("add_task_comment", { task_id: task.data.id, content: "Verified via test" });
    expect(comment.ok).toBe(true);

    // 4. Channels & messages
    const chan = await run("create_channel", { name: "mcp-alerts" });
    expect(chan.ok).toBe(true);
    const msg = await run("send_message", { channel_id: chan.data.id, content: "Ping from MCP" });
    expect(msg.ok).toBe(true);

    // 5. Calendar & recurring reminder
    const ev = await run("create_calendar_event", {
      title: "MCP Review",
      start_time: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(ev.ok).toBe(true);

    const rem = await run("create_reminder", {
      title: "Weekly MCP Audit",
      due_date: "2026-12-06",
      repeat_type: "Weekly",
    });
    expect(rem.ok).toBe(true);
    const completed = await run("complete_reminder", { reminder_id: rem.data.id });
    expect(completed.ok).toBe(true);
    expect(completed.data.next.due_date).toBe("2026-12-13");

    // 6. SOPs & Time Entries
    const sop = await run("create_sop", { title: "MCP Runbook", content: "Run npm run mcp" });
    expect(sop.ok).toBe(true);
    const te = await run("create_time_entry", { project_id: proj.data.id, duration_seconds: 900 });
    expect(te.ok).toBe(true);

    expect(audits.every((a) => a.status === "ok")).toBe(true);
  });

  it("enforces disabled, readOnly, and per-module permission gates", async () => {
    const disabledRes = await executeFlowsyncTool(
      "list_projects",
      {},
      { client: store, config: createDefaultMcpConfig({ enabled: false }), onAudit: (a) => audits.push(a) },
    );
    expect(disabledRes.ok).toBe(false);
    expect(disabledRes.audit.status).toBe("denied");

    const readOnlyConfig = createDefaultMcpConfig({ readOnly: true });
    const readRes = await executeFlowsyncTool("list_tasks", {}, { client: store, config: readOnlyConfig });
    expect(readRes.ok).toBe(true);
    const writeBlocked = await executeFlowsyncTool(
      "create_task",
      { title: "Should fail" },
      { client: store, config: readOnlyConfig },
    );
    expect(writeBlocked.ok).toBe(false);
    expect(writeBlocked.audit.status).toBe("denied");

    const modConfig = createDefaultMcpConfig({ allowedModules: { tasks: false } as any });
    const modBlocked = await executeFlowsyncTool("list_tasks", {}, { client: store, config: modConfig });
    expect(modBlocked.ok).toBe(false);
    expect(modBlocked.audit.status).toBe("denied");
  });
});
