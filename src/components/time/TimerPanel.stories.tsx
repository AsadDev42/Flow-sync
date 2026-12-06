import type { Meta, StoryObj } from "@storybook/react";
import TimerPanel from "./TimerPanel";
import type { Project, Task, TimeEntry } from "@/lib/database.types";

const tasks: Task[] = [
  { id: "t1", project_id: "p1", title: "Design the onboarding flow" },
  { id: "t2", project_id: "p1", title: "Fix the billing webhook" },
];

const projects: Project[] = [
  { id: "p1", workspace_id: "ws1", name: "Flow-sync", created_by: "u1" },
  { id: "p2", workspace_id: "ws1", name: "Pixel2Tech", created_by: "u1" },
];

const runningEntry: TimeEntry = {
  id: "e1",
  workspace_id: "ws1",
  user_id: "u1",
  task_id: "t1",
  project_id: "p1",
  description: "Designing the onboarding flow",
  start_time: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
  entry_type: "timer",
  task_title: "Design the onboarding flow",
  project_name: "Flow-sync",
};

const pausedEntry: TimeEntry = {
  ...runningEntry,
  id: "e2",
  paused_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
  paused_seconds: 0,
};

const noop = () => {};

const meta: Meta<typeof TimerPanel> = {
  title: "Time/TimerPanel",
  component: TimerPanel,
  args: {
    tasks,
    projects,
    onStart: noop,
    onPause: noop,
    onResume: noop,
    onStop: noop,
  },
};

export default meta;
type Story = StoryObj<typeof TimerPanel>;

export const Idle: Story = { args: { entry: null } };

export const Running: Story = { args: { entry: runningEntry } };

export const Paused: Story = { args: { entry: pausedEntry } };
