export const taskFieldTypes = ["text", "number", "date"] as const;
export type TaskFieldType = (typeof taskFieldTypes)[number];
export type TaskFieldDefinition = { id: string; name: string; type: TaskFieldType; archived: boolean };
export type TaskFieldValue = string | number;
export const taskFieldLimit = 24;

export function supportsTaskFieldManagement(role: string): boolean {
  return ["Super Admin", "Owner", "Admin"].includes(role);
}

export function taskFieldName(raw: string) {
  const value = raw.trim().replace(/\s+/g, " ");
  if (!value || value.length > 60) throw new Error("Field names must be 1–60 characters.");
  return value;
}

export function isTaskFieldType(value: unknown): value is TaskFieldType {
  return taskFieldTypes.some(type => type === value);
}

export function taskFieldValue(type: TaskFieldType, raw: string): TaskFieldValue | null {
  const value = raw.trim();
  if (!value) return null;
  if (type === "text") {
    if (value.length > 500) throw new Error("Text must be 500 characters or fewer.");
    return value;
  }
  if (type === "number") {
    const parsed = Number(value);
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(parsed) || Math.abs(parsed) > Number.MAX_SAFE_INTEGER) {
      throw new Error("Enter a valid number.");
    }
    return parsed;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) throw new Error("Enter a real date.");
  const date = new Date(value + "T00:00:00Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Enter a real date.");
  return value;
}
