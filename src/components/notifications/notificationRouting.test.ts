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

  it("opens canonical scoped Leave notices, retaining compatibility with old ones", () => {
    for (const tab of ["approvals", "my"]) {
      const link = `/leave?tab=${tab}&request=leave-a1&workspace=ws_demo`;
      expect(notificationDestination({ type: "leave", link })).toBe(link);
      expect(notificationDestination({ type: "task", link })).toBeNull();
    }
    expect(notificationDestination({ type: "leave", link: "/leave?tab=approvals&request=leave-a1" })).toBeNull();
    expect(notificationDestination({ type: "leave", link: "/leave?tab=approvals&request=leave-a1&workspace=ws_demo&request=other" })).toBeNull();
  });

  it("routes only a canonical project comment mention", () => {
    const link = "/projects/proj_1?tab=discussion&comment=comment-2";
    expect(notificationDestination({ type: "mention", link })).toBe(link);
    expect(notificationDestination({ type: "message", link })).toBeNull();
    expect(notificationDestination({ type: "mention", link: link + "&extra=yes" })).toBeNull();
    expect(notificationDestination({ type: "mention", link: "/projects/proj_1?tab=discussion" })).toBeNull();
  });

  it("does not open unrecognized, mismatched, or non-module destinations", () => {
    expect(notificationDestination({ type: "message", link: "/payroll" })).toBeNull();
    expect(notificationDestination({ type: "meeting", link: "https://example.com/calendar" })).toBeNull();
    expect(notificationDestination({ type: "meeting", link: "/calendar?event=unverified" })).toBeNull();
    expect(notificationDestination({ type: "unknown", link: "/calendar" })).toBeNull();
  });
});
