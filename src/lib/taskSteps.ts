import type { Subtask } from "./database.types";

// Older rows without positions share the starting rank; creation time/id
// keep their relative order, and new rows can append after them.
const UNPOSITIONED = 0;

function stepPosition(row: Subtask): number {
  return typeof row.position === "number" && Number.isFinite(row.position) ? row.position : UNPOSITIONED;
}

// Older task sheets wrote only completed, while MCP wrote is_completed/is_done.
export function isTaskStepComplete(row: Subtask): boolean {
  return row.completed ?? row.is_completed ?? row.is_done ?? false;
}

export function taskStepCompletionPatch(checked: boolean) {
  return { completed: checked, is_completed: checked, is_done: checked };
}

export function sortTaskSteps(rows: Subtask[]): Subtask[] {
  return [...rows].sort((a, b) => {
    const first = stepPosition(a);
    const second = stepPosition(b);
    if (first !== second) return first - second;
    return (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id);
  });
}

export function nextTaskStepPosition(rows: Subtask[]): number {
  return rows.reduce((highest, row) => Math.max(highest, stepPosition(row)), 0) + 1;
}

/** Move one row with a sparse position. Repair old tied/missing positions only
 * when they prevent expressing the move as a single write. */
export function moveTaskStep(rows: Subtask[], id: string, direction: -1 | 1) {
  const ordered = sortTaskSteps(rows);
  const from = ordered.findIndex((row) => row.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ordered.length) return [];
  const [moving] = ordered.splice(from, 1);
  ordered.splice(to, 0, moving);
  const lower = to > 0 ? stepPosition(ordered[to - 1]) : undefined;
  const upper = to + 1 < ordered.length ? stepPosition(ordered[to + 1]) : undefined;
  const next = lower === undefined ? (upper ?? 0) - 1
    : upper === undefined ? lower + 1 : lower / 2 + upper / 2;
  if (Number.isFinite(next) && (lower === undefined || next > lower) && (upper === undefined || next < upper)) {
    return [{ id, position: next }];
  }
  return ordered.flatMap((row, index) => row.position === index ? [] : [{ id: row.id, position: index }]);
}
