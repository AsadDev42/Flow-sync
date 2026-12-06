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

describe("queued reminders read the current state", () => {
  afterEach(() => vi.useRealTimers());

  it.each(["Completed", "Deleted", "Snoozed"])("does not fire at the old time when %s", async status => {
    vi.useFakeTimers();
    const now = Date.now();
    const row = {
      id: "queued-test", title: "Queued reminder", status: "Upcoming", due_date: "2026-12-06",
      schedules: [{ id: "queued-schedule", notify_at: new Date(now + 1_000).toISOString() }],
    };
    reminder.list.mockResolvedValue([row]);
    render(<GlobalReminders />);
    await vi.advanceTimersByTimeAsync(0);
    reminder.list.mockResolvedValue(status === "Deleted" ? [] : [{
      ...row, status, snoozed_until: new Date(now + 3_000).toISOString(),
    }]);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(reminder.toast).not.toHaveBeenCalled();
    if (status === "Snoozed") {
      await vi.advanceTimersByTimeAsync(2_000);
      expect(reminder.toast).toHaveBeenCalledOnce();
      expect(reminder.mark).toHaveBeenCalledWith("queued-schedule");
    }
  });
});
