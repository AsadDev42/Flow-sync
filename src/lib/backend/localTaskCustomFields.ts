import { isProjectVisible, projectAccess } from "../projectAccess";
import { taskAccess } from "../taskAccess";
import {
  isTaskFieldType, supportsTaskFieldManagement, taskFieldLimit, taskFieldName, taskFieldValue,
  type TaskFieldDefinition, type TaskFieldType, type TaskFieldValue,
} from "../taskCustomFields";
import { backendMode } from "./index";
import { LocalQueryBuilder, localAuth } from "./local";
import { verifyWorkspaceRole } from "./workspaceMembership";

export type TaskFieldTarget = { workspaceId: string; projectId: string; taskId: string };
export type TaskFieldsSnapshot = {
  definitions: TaskFieldDefinition[];
  values: Record<string, TaskFieldValue>;
  canManage: boolean;
  canEdit: boolean;
};

const key = (parts: string[]) => "flowsync.demo.task-fields.v1:" + JSON.stringify(parts);
const invalidScope = () => new Error("These fields are not available for this task.");

function readList<T>(store: Storage, storageKey: string, verify: (v: unknown) => v is T): T[] {
  const raw = store.getItem(storageKey);
  if (raw == null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(verify)) throw new Error("Saved custom fields could not be read.");
  return parsed;
}

function validDefinition(row: unknown): row is TaskFieldDefinition {
  if (!row || typeof row !== "object") return false;
  const { id, name, type, archived } = row as Partial<TaskFieldDefinition>;
  return typeof id === "string" && !!id && typeof name === "string" && !!name && isTaskFieldType(type) && typeof archived === "boolean";
}

type SavedValue = { id: string; value: TaskFieldValue };
function validValue(row: unknown): row is SavedValue {
  if (!row || typeof row !== "object") return false;
  const { id, value } = row as Partial<SavedValue>;
  return typeof id === "string" && !!id && (typeof value === "string" || (typeof value === "number" && Number.isFinite(value)));
}

async function authorize(target: TaskFieldTarget, store: Storage) {
  if (backendMode !== "local") throw new Error("Custom fields are available only in the local demo.");
  const { workspaceId, projectId, taskId } = target;
  const actor = (await localAuth.getUser()).data.user?.id;
  if (!actor || !workspaceId || !projectId || !taskId) throw invalidScope();
  const [memberResponse, projectResponse, taskResponse] = await Promise.all([
    new LocalQueryBuilder("workspace_members").select("*").eq("workspace_id", workspaceId).eq("user_id", actor),
    new LocalQueryBuilder("projects").select("*").eq("id", projectId),
    new LocalQueryBuilder("tasks").select("*").eq("id", taskId),
  ]);
  const membership = verifyWorkspaceRole(memberResponse.data ?? [], workspaceId, actor, true);
  const project = projectResponse.data?.[0];
  const task = taskResponse.data?.[0];
  // Legacy demo tasks may omit workspace_id; only then derive it from a unique, verified project.
  if (memberResponse.error || projectResponse.error || taskResponse.error || !membership
    || projectResponse.data?.length !== 1 || taskResponse.data?.length !== 1
    || project.workspace_id !== workspaceId || task.project_id !== projectId
    || (task.workspace_id != null && task.workspace_id !== workspaceId)) throw invalidScope();

  const viewAll = projectAccess(membership.role).viewAll;
  if (!viewAll) {
    const [membersResponse, assignedResponse] = await Promise.all([
      new LocalQueryBuilder("project_members").select("*").eq("project_id", projectId).eq("user_id", actor),
      new LocalQueryBuilder("tasks").select("*").eq("project_id", projectId).eq("assignee_id", actor),
    ]);
    if (membersResponse.error || assignedResponse.error) throw invalidScope();
    const scoped = (r: { workspace_id?: string }) => r.workspace_id == null || r.workspace_id === workspaceId;
    const project_members = [...(Array.isArray(project.project_members) ? project.project_members : []), ...membersResponse.data ?? []].filter(scoped);
    const assigned = (assignedResponse.data ?? []).some(scoped) ? [projectId] : [];
    if (!isProjectVisible({ ...project, project_members }, actor, false, assigned)) throw invalidScope();
  }

  const saved = store.getItem("oneflow_rolePermissions");
  const explicit: unknown = saved == null ? undefined : JSON.parse(saved)?.[membership.role]?.["Edit Tasks"];
  const defaultEdit = ["Admin", "Manager", "Team Lead", "Member"].includes(membership.role);
  return {
    canManage: supportsTaskFieldManagement(membership.role),
    canEdit: taskAccess(membership.role, { "Edit Tasks": saved == null ? defaultEdit : explicit === true }).edit,
    definitionsKey: key([workspaceId, projectId]),
    valuesKey: key([workspaceId, projectId, taskId]),
  };
}

function noDuplicate(definitions: TaskFieldDefinition[], name: string, except?: string) {
  if (definitions.some(field => field.id !== except && field.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("A field with that name already exists in this project.");
  }
}

export const localTaskCustomFields = {
  async read(target: TaskFieldTarget): Promise<TaskFieldsSnapshot> {
    const store = localStorage;
    const { definitionsKey, valuesKey, canEdit, canManage } = await authorize(target, store);
    const definitions = readList(store, definitionsKey, validDefinition);
    const visible = new Set(definitions.filter(field => !field.archived).map(field => field.id));
    const values = Object.fromEntries(readList(store, valuesKey, validValue).filter(row => visible.has(row.id)).map(row => [row.id, row.value]));
    return { definitions: canManage ? definitions : definitions.filter(field => !field.archived), values, canEdit, canManage };
  },
  async create(target: TaskFieldTarget, rawName: string, type: TaskFieldType) {
    const store = localStorage;
    const scope = await authorize(target, store);
    if (!scope.canManage) throw new Error("Only a workspace admin can manage project fields.");
    const definitions = readList(store, scope.definitionsKey, validDefinition);
    const name = taskFieldName(rawName);
    if (!isTaskFieldType(type)) throw new Error("Choose a supported field type.");
    if (definitions.length >= taskFieldLimit) throw new Error("This demo supports up to 24 fields per project.");
    noDuplicate(definitions, name);
    store.setItem(scope.definitionsKey, JSON.stringify([...definitions, { id: crypto.randomUUID(), name, type, archived: false }]));
  },
  async update(target: TaskFieldTarget, id: string, patch: { name: string } | { archived: boolean }) {
    const store = localStorage;
    const scope = await authorize(target, store);
    if (!scope.canManage) throw new Error("Only a workspace admin can manage project fields.");
    const definitions = readList(store, scope.definitionsKey, validDefinition);
    const field = definitions.find(item => item.id === id);
    if (!field) throw new Error("This field no longer exists.");
    const name = "name" in patch ? taskFieldName(patch.name) : field.name;
    noDuplicate(definitions, name, id);
    const archived = "archived" in patch ? patch.archived === true : field.archived;
    store.setItem(scope.definitionsKey, JSON.stringify(definitions.map(item => item.id === id ? { ...item, name, archived } : item)));
  },
  async save(target: TaskFieldTarget, id: string, rawValue: string) {
    const store = localStorage;
    const scope = await authorize(target, store);
    if (!scope.canEdit) throw new Error("You do not have permission to edit this task.");
    const field = readList(store, scope.definitionsKey, validDefinition).find(item => item.id === id && !item.archived);
    if (!field) throw new Error("This field is no longer available.");
    const value = taskFieldValue(field.type, rawValue);
    const values = readList(store, scope.valuesKey, validValue).filter(row => row.id !== id);
    store.setItem(scope.valuesKey, JSON.stringify(value == null ? values : [...values, { id, value }]));
  },
};
