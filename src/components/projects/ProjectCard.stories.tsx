import type { Meta, StoryObj } from "@storybook/react";
import ProjectCard from "./ProjectCard";
import type { Project } from "@/lib/database.types";

const noop = () => {};

const members = [
  { user_id: "user-1", profiles: { name: "Ayesha Khan", avatar_url: null } },
  { user_id: "user-2", profiles: { name: "Bilal Ahmed", avatar_url: null } },
  { user_id: "user-3", profiles: { name: "Sara Malik", avatar_url: null } },
  { user_id: "user-4", profiles: { name: "Omar Farooq", avatar_url: null } },
  { user_id: "user-5", profiles: { name: "Hira Shah", avatar_url: null } },
];

const baseProject: Project = {
  id: "project-1",
  workspace_id: "workspace-1",
  name: "Website Redesign Q3",
  description: "Rebuild the marketing site on the new design system, migrate the blog, and ship the refreshed pricing pages.",
  status: "Active",
  priority: "High",
  due_date: "2026-09-30",
  created_by: "user-1",
  is_archived: false,
  created_at: "2026-07-02T09:00:00.000Z",
};

const meta: Meta<typeof ProjectCard> = {
  title: "Projects/ProjectCard",
  component: ProjectCard,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 420 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    onOpen: noop,
    onEdit: noop,
    onDelete: noop,
    onDuplicate: noop,
    onArchive: noop,
  },
};

export default meta;
type Story = StoryObj<typeof ProjectCard>;

export const Default: Story = {
  args: {
    project: baseProject,
    progress: { total: 24, done: 10, percent: 42 },
    members,
  },
};

export const Planning: Story = {
  args: {
    project: {
      ...baseProject,
      id: "project-2",
      name: "Mobile App Discovery",
      description: "Research, wireframes, and a clickable prototype for the companion mobile app.",
      status: "Planning",
      priority: "Normal",
      due_date: "2026-11-15",
    },
    progress: { total: 0, done: 0, percent: 0 },
    members: members.slice(0, 2),
  },
};

export const HighProgress: Story = {
  args: {
    project: {
      ...baseProject,
      id: "project-3",
      name: "Billing Migration",
      description: "Move subscriptions to the new billing provider and reconcile historical invoices.",
      status: "Review",
      priority: "Urgent",
      due_date: "2026-08-20",
    },
    progress: { total: 38, done: 35, percent: 92 },
    members: members.slice(0, 3),
  },
};

export const Archived: Story = {
  args: {
    project: {
      ...baseProject,
      id: "project-4",
      name: "Spring Campaign Landing Pages",
      description: "Seasonal campaign pages, retired after the campaign wrapped up.",
      status: "Completed",
      priority: "Low",
      due_date: "2026-04-30",
      is_archived: true,
    },
    progress: { total: 16, done: 16, percent: 100 },
    members: members.slice(0, 4),
  },
};
