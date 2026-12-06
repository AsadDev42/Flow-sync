export const taskTemplates = [
  {
    id: "review",
    name: "Review a draft",
    summary: "Ask someone to check a draft and say what to change.",
    notes: "Draft link:\nWhat should we check?\nWhere should we leave feedback?",
  },
  {
    id: "bug",
    name: "Fix a bug",
    summary: "Show the problem so someone can see it and check the fix.",
    notes: "What went wrong?\nSteps to see the problem:\nWhat should happen instead?\nHow will we check the fix?",
  },
  {
    id: "handoff",
    name: "Plan a handoff",
    summary: "Give the next person what they need to pick up the work.",
    notes: "Who takes over?\nWhat is ready now?\nWhat still needs to be done?\nUseful links:",
  },
] as const;

export function addTaskTemplateNotes(description: string, notes: string) {
  if (description.includes(notes)) return description;
  if (!description.trim()) return notes;
  const separator = description.endsWith("\n\n") ? "" : description.endsWith("\n") ? "\n" : "\n\n";
  return description + separator + notes;
}
