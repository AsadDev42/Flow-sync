import { describe, expect, it } from "vitest";
import { notificationDestination } from "./notificationRouting";

describe("notification destinations", () => {
  it.each([
    ["mention", "/channels"],
    ["channel_invite", "/channels"],
    ["meeting", "/calendar"],
    ["leave", "/leave"],
    ["payroll", "/payroll"],
    ["reminder", "/reminders"],
  ])("retains the supported %s module destination", (type, link) => {
    expect(notificationDestination({ type, link })).toBe(link);
  });

  it("accepts only canonical task links with safe project and task IDs", () => {
    expect(notificationDestination({ type: "task", link: "/tasks?project=project_1&task=task-2" })).toBe("/tasks?project=project_1&task=task-2");
    expect(notificationDestination({ type: "task", link: "/tasks?project=project_1&task=task-2&extra=value" })).toBeNull();
    expect(notificationDestination({ type: "task", link: "/tasks?project=project_1&task=task-2\n" })).toBeNull();
  });

  it("does not open unrecognized, mismatched, or non-module destinations", () => {
    expect(notificationDestination({ type: "message", link: "/payroll" })).toBeNull();
    expect(notificationDestination({ type: "meeting", link: "https://example.com/calendar" })).toBeNull();
    expect(notificationDestination({ type: "meeting", link: "/calendar?event=unverified" })).toBeNull();
    expect(notificationDestination({ type: "unknown", link: "/calendar" })).toBeNull();
  });
});
