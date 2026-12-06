import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { extname, isAbsolute } from "node:path";
import { z } from "zod";

export const MAX_BYTES = 4 * 1024 * 1024;
export const MAX_PROJECTS = 1000;
export const MAX_TASKS = 5000;

export const recordId = z.string().max(128).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
const label = (max: number) => z.string().trim().min(1).max(max);
export const statusName = label(40);

export const workspaceSchema = z.strictObject({ id: recordId, name: label(180) });
export const projectSchema = z.strictObject({
  id: recordId,
  workspaceId: recordId,
  name: label(180),
  status: statusName,
});
export const taskSchema = z.strictObject({
  id: recordId,
  workspaceId: recordId,
  projectId: recordId,
  title: label(180),
  status: statusName,
  priority: label(40).optional(),
  dueDate: z.iso.date().optional(),
});
const snapshotSchema = z.strictObject({
  format: z.literal("flowsync-workspace-v1"),
  workspace: workspaceSchema,
  projects: z.array(projectSchema).max(MAX_PROJECTS),
  tasks: z.array(taskSchema).max(MAX_TASKS),
});

export class SnapshotError extends Error {}
type Snapshot = z.infer<typeof snapshotSchema>;

export function validateSnapshot(raw: unknown, selectedWorkspace: string): Snapshot {
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SnapshotError("Snapshot schema is invalid. Export only the documented project and task fields.");
  }
  const data = parsed.data;
  if (data.workspace.id !== selectedWorkspace) {
    throw new SnapshotError("Snapshot does not match the configured workspace.");
  }
  const projectIds = new Set<string>();
  for (const project of data.projects) {
    if (project.workspaceId !== selectedWorkspace || projectIds.has(project.id)) {
      throw new SnapshotError("Snapshot contains out-of-scope projects or duplicate project IDs.");
    }
    projectIds.add(project.id);
  }
  const taskIds = new Set<string>();
  for (const task of data.tasks) {
    if (task.workspaceId !== selectedWorkspace || !projectIds.has(task.projectId) || taskIds.has(task.id)) {
      throw new SnapshotError("Snapshot contains out-of-scope tasks, missing project references, or duplicate task IDs.");
    }
    taskIds.add(task.id);
  }
  return data;
}

export function parseStartupArgs(args: string[]) {
  if (args.length !== 4 || args[0] !== "--snapshot" || args[2] !== "--workspace") {
    throw new SnapshotError("Usage: node dist/server.js --snapshot <absolute-json-path> --workspace <id>");
  }
  const path = args[1] ?? "";
  const workspace = args[3] ?? "";
  if (!isAbsolute(path) || path.startsWith("//") || path.startsWith("\\\\") || extname(path).toLowerCase() !== ".json") {
    throw new SnapshotError("Choose an absolute local JSON file in the MCP host configuration.");
  }
  if (!recordId.safeParse(workspace).success) {
    throw new SnapshotError("The configured workspace ID is invalid.");
  }
  return { path, workspace };
}

/** Read only the operator-selected path once, before connecting to the host. */
export async function loadSnapshot(path: string, workspace: string): Promise<Snapshot> {
  let bytes: Buffer;
  try {
    const entry = await lstat(path);
    if (!entry.isFile() || entry.size > MAX_BYTES) throw new SnapshotError("Choose a regular JSON file no larger than 4 MiB.");
    const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const metadata = await handle.stat();
      if (!metadata.isFile() || metadata.size > MAX_BYTES) throw new SnapshotError("Choose a regular JSON file no larger than 4 MiB.");
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let count = 0;
      while (count < buffer.length) {
        const { bytesRead } = await handle.read(buffer, count, buffer.length - count, count);
        if (!bytesRead) break;
        count += bytesRead;
      }
      if (count > MAX_BYTES) throw new SnapshotError("Snapshot exceeds 4 MiB.");
      bytes = buffer.subarray(0, count);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof SnapshotError) throw error;
    throw new SnapshotError("Could not read the configured snapshot file.");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new SnapshotError("Snapshot must contain valid UTF-8 JSON.");
  }
  return validateSnapshot(raw, workspace);
}
