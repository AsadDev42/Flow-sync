import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import GlobalReminders from "./GlobalReminders";

const reminder = vi.hoisted(() => ({
  list: vi.fn(), mark: vi.fn(async () => undefined), toast: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { reminders: { list: reminder.list, markScheduleNotified: reminder.mark } } }));
vi.mock("@/contexts/WorkspaceContext", () => ({ useWorkspace: () => ({
  activeWorkspace: { id: "sample-workspace" }, userProfile: { id: "sample-user" },
}) }));
vi.mock("sonner", () => ({ toast: reminder.toast }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("in-app reminder consent", () => {
  it.each(["default", "granted", "denied"])("never prompts from polling when permission is %s", async permission => {
    const requestPermission = vi.fn();
    const notification = vi.fn(function () { /* No actual OS notification in unit tests. */ });
    vi.stubGlobal("Notification", Object.assign(notification, { permission, requestPermission }));
    reminder.list.mockResolvedValue([{
      id: "sample-reminder", title: "Sample reminder", status: "Pending", due_date: "2026-12-06",
      schedules: [{ id: "sample-schedule", notify_at: new Date(Date.now() - 1_000).toISOString() }],
    }]);
    render(<GlobalReminders />);
    await waitFor(() => expect(reminder.toast).toHaveBeenCalledOnce());
    expect(requestPermission).not.toHaveBeenCalled();
    expect(notification).toHaveBeenCalledTimes(permission === "granted" ? 1 : 0);
    expect(reminder.mark).toHaveBeenCalledWith("sample-schedule");
  });
});
