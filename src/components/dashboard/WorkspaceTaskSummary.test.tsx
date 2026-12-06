import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkspaceTaskSummary from "./WorkspaceTaskSummary";
import { countMyTasks } from "./taskSummary";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/backend", () => ({ backendMode: "local", db: { from: mocks.from } }));
afterEach(() => { cleanup(); mocks.from.mockReset(); });

describe("Dashboard task summary", () => {
  it("ignores different people, workspaces, archived and finished rows", () => {
    const sample = { workspace_id: "w", assignee_id: "me", status: "To Do", due_date: "2026-12-06" };
    expect(countMyTasks([
      sample, { ...sample, due_date: "2026-12-04" }, { ...sample, workspace_id: "other" },
      { ...sample, assignee_id: "other" }, { ...sample, is_archived: true }, { ...sample, status: "Done" },
    ], "w", "me", new Date(2026, 11, 6, 12))).toEqual({ open: 2, overdue: 1, dueToday: 1 });
  });

  it("shows a failed source as unavailable, not zero, and refreshes successfully", async () => {
    const whereAssignee = vi.fn().mockResolvedValueOnce({ data: null, error: { message: "temporary" } })
      .mockResolvedValueOnce({ data: [], error: null });
    const whereWorkspace = vi.fn().mockReturnValue({ eq: whereAssignee });
    mocks.from.mockReturnValue({ select: vi.fn().mockReturnValue({ eq: whereWorkspace }) });
    render(<WorkspaceTaskSummary workspaceId="w" userId="me" />);
    expect(screen.getByText(/sample data/i)).toBeInTheDocument();
    expect(await screen.findByText(/couldn’t load task counts/i)).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /refresh my task summary/i }));
    await waitFor(() => expect(screen.getAllByText("0")).toHaveLength(3));
    expect(whereWorkspace).toHaveBeenCalledWith("workspace_id", "w");
    expect(whereAssignee).toHaveBeenCalledWith("assignee_id", "me");
  });
});
