import { describe, expect, it } from "vitest";
import type { Subtask } from "@/lib/database.types";
import { isTaskStepComplete, moveTaskStep, nextTaskStepPosition, sortTaskSteps, taskStepCompletionPatch } from "./taskSteps";

const step = (id: string, options: Partial<Subtask> = {}): Subtask => ({ id, task_id: "task", title: id, ...options });
const apply = (rows: Subtask[], edits: ReturnType<typeof moveTaskStep>) =>
  sortTaskSteps(rows.map(row => ({ ...row, ...edits.find(edit => edit.id === row.id) }))).map(row => row.id);

describe("task steps", () => {
  it("preserves false and true values from each historical writer", () => {
    expect(isTaskStepComplete(step("UI", { completed: false, is_done: true }))).toBe(false);
    expect(isTaskStepComplete(step("MCP", { is_completed: true }))).toBe(true);
    expect(isTaskStepComplete(step("schema", { is_done: true }))).toBe(true);
    expect(isTaskStepComplete(step("fresh"))).toBe(false);
    expect(taskStepCompletionPatch(true)).toEqual({ completed: true, is_completed: true, is_done: true });
  });
  it("keeps deterministic legacy ordering and appends beyond the highest position", () => {
    const rows = [step("b", { created_at: "2026-01-15" }), step("a", { created_at: "2026-01-12" }), step("c", { position: 12 })];
    expect(sortTaskSteps(rows).map(row => row.id)).toEqual(["a", "b", "c"]);
    expect(nextTaskStepPosition(rows)).toBe(13);
  });
  it("uses just one position write when a sparse move is possible", () => {
    const rows = [step("a", { position: 1 }), step("b", { position: 4 }), step("c", { position: 10 })];
    expect(moveTaskStep(rows, "b", 1)).toEqual([{ id: "b", position: 11 }]);
    expect(apply(rows, moveTaskStep(rows, "c", -1))).toEqual(["a", "c", "b"]);
    expect(moveTaskStep(rows, "a", -1)).toEqual([]);
    expect(moveTaskStep(rows, "missing", 1)).toEqual([]);
  });
  it("repairs tied unpositioned ranks only when a single write cannot express the move", () => {
    const rows = [step("a"), step("b"), step("c")];
    expect(apply(rows, moveTaskStep(rows, "c", -1))).toEqual(["a", "c", "b"]);
  });
});
