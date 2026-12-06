import { describe, expect, it } from "vitest";
import { addTaskTemplateNotes, taskTemplates } from "./taskTemplates";

describe("task template starter notes", () => {
  const [, bug] = taskTemplates;

  it("fills a blank description only with editable starter notes", () => {
    expect(addTaskTemplateNotes(" ", bug.notes)).toBe(bug.notes);
    expect(bug.notes).toContain("What should happen instead?");
  });

  it("keeps every character of existing notes when adding a template", () => {
    const draft = "Video shows the failed save. ";
    expect(addTaskTemplateNotes(draft, bug.notes)).toBe(draft + "\n\n" + bug.notes);
    expect(addTaskTemplateNotes(draft + "\n", bug.notes)).toBe(draft + "\n\n" + bug.notes);
  });

  it("does not insert identical starter notes twice", () => {
    const description = "Video attached.\n\n" + bug.notes;
    expect(addTaskTemplateNotes(description, bug.notes)).toBe(description);
  });
});
