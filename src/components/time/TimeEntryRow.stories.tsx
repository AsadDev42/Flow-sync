import type { Meta, StoryObj } from "@storybook/react";
import TimeEntryRow from "./TimeEntryRow";
import type { TimeEntry } from "@/lib/database.types";

const start = new Date();
start.setHours(9, 0, 0, 0);
const end = new Date(start.getTime() + 90 * 60 * 1000);

const completed: TimeEntry = {
  id: "e1",
  workspace_id: "ws1",
  user_id: "u1",
  task_id: "t1",
  project_id: "p1",
  description: "Designing the onboarding flow",
  start_time: start.toISOString(),
  end_time: end.toISOString(),
  duration_seconds: 90 * 60,
  entry_type: "timer",
  task_title: "Design the onboarding flow",
  project_name: "Flow-sync",
};

const manual: TimeEntry = {
  ...completed,
  id: "e2",
  description: "Client call and follow-up notes",
  entry_type: "manual",
  task_id: undefined,
  task_title: undefined,
};

const running: TimeEntry = {
  ...completed,
  id: "e3",
  description: "Fixing the billing webhook",
  start_time: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
  end_time: undefined,
  duration_seconds: undefined,
  task_title: "Fix the billing webhook",
};

const noop = () => {};

const meta: Meta<typeof TimeEntryRow> = {
  title: "Time/TimeEntryRow",
  component: TimeEntryRow,
  args: {
    onEdit: noop,
    onDelete: noop,
  },
};

export default meta;
type Story = StoryObj<typeof TimeEntryRow>;

export const Completed: Story = { args: { entry: completed } };

export const Manual: Story = { args: { entry: manual } };

export const Running: Story = { args: { entry: running } };
