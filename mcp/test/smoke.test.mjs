import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { validateSnapshot, parseStartupArgs } from "../dist/snapshot.js";

const serverPath = fileURLToPath(new URL("../dist/server.js", import.meta.url));
const samplePath = fileURLToPath(new URL("../fixtures/workspace.sample.json", import.meta.url));
const sample = JSON.parse(await readFile(samplePath, "utf8"));
const workspace = "demo-workspace";
const responseData = (response) => {
  assert.notEqual(response.isError, true);
  assert.equal(response.content[0]?.type, "text");
  assert.deepEqual(response.structuredContent, JSON.parse(response.content[0].text));
  return response.structuredContent;
};

test("local MCP handshake and project/task queries over stdio", { timeout: 15_000 }, async () => {
  const client = new Client({ name: "flowsync-smoke", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath, "--snapshot", samplePath, "--workspace", workspace],
  });
  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.name, "flowsync-snapshot");

    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(({ name }) => name).sort(), ["get_task", "list_projects", "list_tasks"]);
    for (const tool of tools) assert.equal(tool.annotations?.readOnlyHint, true);

    const first = responseData(await client.callTool({ name: "list_projects", arguments: { limit: 1 } }));
    assert.equal(first.workspace.id, workspace);
    assert.equal(first.items[0]?.id, "project-design");
    assert.equal(first.nextOffset, 1);
    const second = responseData(await client.callTool({ name: "list_projects", arguments: { offset: first.nextOffset, limit: 1 } }));
    assert.equal(second.items[0]?.id, "project-content");
    assert.equal(second.nextOffset, null);

    const filtered = responseData(await client.callTool({
      name: "list_tasks", arguments: { projectId: "project-design", status: "In Review" },
    }));
    assert.deepEqual(filtered.items.map(({ id }) => id), ["task-review"]);

    const found = responseData(await client.callTool({ name: "get_task", arguments: { taskId: "task-review" } }));
    assert.equal(found.task.dueDate, "2026-12-11");

    const absent = await client.callTool({ name: "get_task", arguments: { taskId: "unlisted-task" } });
    assert.equal(absent.isError, true);

    const invalid = await client.callTool({ name: "list_tasks", arguments: { limit: 101 } });
    assert.equal(invalid.isError, true);
  } finally {
    await client.close();
  }
});

test("startup requires an explicitly selected workspace and file", () => {
  assert.deepEqual(parseStartupArgs(["--snapshot", samplePath, "--workspace", workspace]), { path: samplePath, workspace });
  assert.throws(() => parseStartupArgs([]), /Usage/);
  assert.throws(() => parseStartupArgs(["--snapshot", "relative.json", "--workspace", workspace]), /absolute local JSON/);
});

test("snapshot validation refuses mismatched scope and contradictory records", () => {
  assert.equal(validateSnapshot(sample, workspace).projects.length, 2);
  assert.throws(() => validateSnapshot(sample, "different-workspace"), /configured workspace/);

  const foreignProject = structuredClone(sample);
  foreignProject.projects[0].workspaceId = "different-workspace";
  assert.throws(() => validateSnapshot(foreignProject, workspace), /out-of-scope projects/);

  const missingProject = structuredClone(sample);
  missingProject.tasks[0].projectId = "unlisted-project";
  assert.throws(() => validateSnapshot(missingProject, workspace), /missing project references/);

  const duplicateTask = structuredClone(sample);
  duplicateTask.tasks.push({ ...duplicateTask.tasks[0] });
  assert.throws(() => validateSnapshot(duplicateTask, workspace), /duplicate task IDs/);
});

test("snapshot validation rejects fields outside the curated project/task contract", () => {
  const extraField = structuredClone(sample);
  extraField.tasks[0].description = "not part of this export contract";
  assert.throws(() => validateSnapshot(extraField, workspace), /Snapshot schema is invalid/);
});
