export const MAX_PROJECT_STARTER_TASKS = 12;
export const MAX_PROJECT_STARTER_TITLE_LENGTH = 120;

export const projectStarterPresets = [
  { label: "Client delivery", tasks: ["Confirm project scope", "Prepare the first draft", "Collect client feedback", "Deliver the final work"] },
  { label: "Website launch", tasks: ["Confirm pages and content", "Review the design", "Test desktop and mobile", "Prepare the launch checklist"] },
] as const;

export function parseProjectStarterTasks(input: string) {
  const titles = input.split(/\r?\n/).map((row) => row.trim()).filter(Boolean);
  if (titles.length > MAX_PROJECT_STARTER_TASKS) return { titles, error: "Add up to 12 starter tasks." };
  if (titles.some((title) => title.length > MAX_PROJECT_STARTER_TITLE_LENGTH)) {
    return { titles, error: "Keep each starter task at 120 characters or fewer." };
  }
  if (new Set(titles.map((title) => title.toLowerCase())).size !== titles.length) {
    return { titles, error: "Each starter task needs a different title." };
  }
  return { titles, error: null };
}
