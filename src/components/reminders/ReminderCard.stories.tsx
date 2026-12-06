import type { Meta, StoryObj } from "@storybook/react";
import ReminderCard from "./ReminderCard";
import type { Reminder } from "./reminderUtils";

const base: Reminder = {
  id: "r1",
  workspace_id: "ws1",
  user_id: "u1",
  title: "Cancel Adobe subscription before renewal",
  description: "Renewal charges the annual plan if not cancelled today.",
  category: "Subscription",
  due_date: "2999-01-15",
  due_time: "09:00:00",
  priority: "High",
  color: "primary",
  status: "Upcoming",
  repeat_type: "None",
  schedules: [{ schedule_type: "At exact time", notify_at: "2999-01-15T09:00:00.000Z" }],
};

const noop = () => {};

const meta: Meta<typeof ReminderCard> = {
  title: "Reminders/ReminderCard",
  component: ReminderCard,
  args: {
    onComplete: noop,
    onEdit: noop,
    onDelete: noop,
    onSnooze: noop,
    onResume: noop,
    onDuplicate: noop,
  },
};

export default meta;
type Story = StoryObj<typeof ReminderCard>;

export const Upcoming: Story = { args: { reminder: base } };

export const Overdue: Story = {
  args: { reminder: { ...base, due_date: "2000-01-15", color: "error", title: "Pay the electricity bill" } },
};

export const Snoozed: Story = {
  args: {
    reminder: {
      ...base,
      status: "Snoozed",
      snoozed_until: new Date(Date.now() + 3600000).toISOString(),
      color: "warning",
    },
  },
};

export const Completed: Story = {
  args: { reminder: { ...base, status: "Completed", color: "success" } },
};

export const Recurring: Story = {
  args: { reminder: { ...base, repeat_type: "Monthly", color: "tertiary" } },
};

// Legacy rows stored raw Tailwind classes in `color`; they must render via
// the mapped token classes, never the raw stored class.
export const LegacyColor: Story = {
  args: { reminder: { ...base, color: "bg-blue-500", title: "Legacy reminder (bg-blue-500 → primary)" } },
};
