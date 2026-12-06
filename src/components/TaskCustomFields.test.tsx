import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TaskCustomFields } from "./TaskCustomFields";
import { localTaskCustomFields } from "@/lib/backend/localTaskCustomFields";

const first = { workspaceId: "ws_flowsync_main", projectId: "proj_01", taskId: "task_01" };
const second = { ...first, taskId: "task_02" };

describe("TaskCustomFields panel", () => {
  beforeEach(() => localStorage.clear());

  it("creates a project field then saves one task value and preserves it after reopening", async () => {
    const firstPanel = render(<TaskCustomFields {...first} role="Owner" canEditTask />);
    fireEvent.click(await screen.findByRole("button", { name: "Manage project fields" }));
    fireEvent.change(screen.getByLabelText("Field name"), { target: { value: "Client reference" } });
    fireEvent.click(screen.getByRole("button", { name: "Add field" }));
    const input = await screen.findByLabelText("Client reference", { exact: true });
    fireEvent.change(input, { target: { value: "A-101" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Client reference" }));
    await screen.findByText("Client reference saved.");
    firstPanel.unmount();

    const nextPanel = render(<TaskCustomFields {...second} role="Owner" canEditTask />);
    expect(await screen.findByLabelText("Client reference", { exact: true })).toHaveValue("");
    nextPanel.rerender(<TaskCustomFields {...first} role="Owner" canEditTask />);
    await waitFor(async () => {
      expect(await screen.findByLabelText("Client reference", { exact: true })).toHaveValue("A-101");
    });
    nextPanel.unmount();
  });

  it("renders a read-only preview without definition or value controls", async () => {
    await localTaskCustomFields.create(first, "Call reference", "text");
    const definition = (await localTaskCustomFields.read(first)).definitions[0];
    await localTaskCustomFields.save(first, definition.id, "Call me");
    const panel = render(<TaskCustomFields {...first} role="Client" canEditTask={false} />);
    expect(await screen.findByText("Call me")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Manage project fields" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save Call reference" })).not.toBeInTheDocument();
    panel.unmount();
  });
});
