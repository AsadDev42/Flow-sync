import type { Meta, StoryObj } from "@storybook/react";
import KanbanCard, { type KanbanTask } from "./KanbanCard";

const meta: Meta<typeof KanbanCard> = {
  title: "Kanban/KanbanCard",
  component: KanbanCard,
  decorators: [
    (Story) => (
      <div style={{ width: 320, padding: 16, background: "var(--background, #fff)" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof KanbanCard>;

const base: KanbanTask = {
  id: "task-1",
  title: "Design new landing page hero",
  description: "Refresh the hero section with the new M3 tokens and updated copy.",
  status: "In Progress",
  priority: "Medium",
  assignee_id: "user-1",
  due_date: new Date(Date.now() + 3 * 86400000).toISOString(),
  project_id: "project-1",
  workspace_id: "workspace-1",
  column_id: "col-2",
  tags: [],
  position: 0,
};

export const Default: Story = {
  args: {
    task: base,
    assigneeName: "Ayesha Khan",
    onClick: () => {},
    onDuplicate: () => {},
    onDelete: () => {},
  },
};

export const UrgentOverdue: Story = {
  args: {
    task: {
      ...base,
      id: "task-2",
      title: "Fix checkout payment failure",
      description: "Customers on Safari are unable to complete payment.",
      priority: "Urgent",
      due_date: new Date(Date.now() - 2 * 86400000).toISOString(),
      status: "To Do",
    },
    assigneeName: "Bilal Ahmed",
    onClick: () => {},
    onDuplicate: () => {},
    onDelete: () => {},
  },
};

export const WithTags: Story = {
  args: {
    task: {
      ...base,
      id: "task-3",
      title: "Prepare Q3 marketing campaign",
      priority: "High",
      tags: ["marketing", "campaign", "q3", "social"],
      due_date: new Date(Date.now() + 7 * 86400000).toISOString(),
    },
    assigneeName: "Sara Malik",
    onClick: () => {},
    onDuplicate: () => {},
    onDelete: () => {},
  },
};

export const Done: Story = {
  args: {
    task: {
      ...base,
      id: "task-4",
      title: "Publish onboarding email sequence",
      priority: "Low",
      status: "Done",
      due_date: new Date(Date.now() - 1 * 86400000).toISOString(),
    },
    assigneeName: "Omar Farooq",
    isDone: true,
    onClick: () => {},
    onDuplicate: () => {},
    onDelete: () => {},
  },
};
