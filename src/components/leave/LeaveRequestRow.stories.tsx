import type { Meta, StoryObj } from "@storybook/react";
import LeaveRequestRow from "./LeaveRequestRow";
import type { LeaveRequest } from "@/lib/database.types";

const base: LeaveRequest = {
  id: "lr1",
  workspace_id: "ws1",
  user_id: "u1",
  leave_type_id: "lt-annual",
  start_date: "2026-12-21",
  end_date: "2026-12-24",
  days_count: 4,
  reason: "Family trip planned months ago.",
  status: "pending",
  created_at: "2026-12-01T09:30:00.000Z",
  type_name: "Annual Leave",
  user_name: "Asad Farooq",
};

const noop = () => {};

const meta: Meta<typeof LeaveRequestRow> = {
  title: "Leave/LeaveRequestRow",
  component: LeaveRequestRow,
  args: {
    colorKey: "primary",
    onCancel: noop,
  },
};

export default meta;
type Story = StoryObj<typeof LeaveRequestRow>;

export const Pending: Story = { args: { request: base } };

export const PendingForApprover: Story = {
  args: { request: base, showRequester: true, onCancel: undefined, onApprove: noop, onReject: noop },
};

export const Approved: Story = {
  args: {
    request: {
      ...base,
      status: "approved",
      approver_id: "u2",
      approver_name: "Sarah Chen",
      decided_by: "u2",
      decided_at: "2026-12-02T11:00:00.000Z",
      decision_note: "Approved — enjoy the break.",
    },
    onCancel: undefined,
  },
};

export const Rejected: Story = {
  args: {
    request: {
      ...base,
      status: "rejected",
      approver_id: "u2",
      approver_name: "Sarah Chen",
      decided_by: "u2",
      decided_at: "2026-12-02T11:00:00.000Z",
      decision_note: "Peak delivery week — please pick dates after the launch.",
    },
    onCancel: undefined,
  },
};

export const Cancelled: Story = {
  args: { request: { ...base, status: "cancelled" }, onCancel: undefined },
};

export const HalfDay: Story = {
  args: {
    request: {
      ...base,
      start_date: "2026-12-18",
      end_date: "2026-12-18",
      days_count: 0.5,
      half_day_start: true,
      reason: "Dentist appointment in the morning.",
    },
  },
};

export const WithAttachment: Story = {
  args: {
    request: {
      ...base,
      type_name: "Sick Leave",
      reason: "Flu — doctor's note attached.",
      attachment_name: "doctor-note.pdf",
      attachment_path: "workspaces/ws1/files/leave-u1-doctor-note.pdf",
    },
    colorKey: "error",
  },
};
