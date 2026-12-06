import { describe, expect, it } from "vitest";
import { STAGE_GUIDE, taskStage } from "./taskWorkflow";

describe("Task workflow affordances", () => {
  it("offers start, review, finish and reopen without guessing unknown custom statuses", () => {
    expect(STAGE_GUIDE["To Do"].next).toBe("In Progress");
    expect(STAGE_GUIDE["In Progress"].next).toBe("In Review");
    expect(STAGE_GUIDE["In Review"].next).toBe("Done");
    expect(STAGE_GUIDE.Done.next).toBe("To Do");
    expect(taskStage(" Awaiting legal approval ")).toBeNull();
  });

  it("recognises legacy completion labels and the default starting stage", () => {
    expect(taskStage(" completed ")).toBe("Done");
    expect(taskStage("IN REVIEW")).toBe("In Review");
    expect(taskStage(undefined)).toBe("To Do");
  });
});
