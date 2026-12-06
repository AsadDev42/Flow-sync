import type { Meta, StoryObj } from "@storybook/react";
import { AlarmClock, CalendarDays, Palmtree, Sun } from "lucide-react";
import AiSuggestionChips from "./AiSuggestionChips";

const meta: Meta<typeof AiSuggestionChips> = {
  title: "AI/AiSuggestionChips",
  component: AiSuggestionChips,
};

export default meta;
type Story = StoryObj<typeof AiSuggestionChips>;

export const Default: Story = {
  args: {
    suggestions: [
      { icon: AlarmClock, label: "Show overdue tasks", query: "Show overdue tasks" },
      { icon: Palmtree, label: "Who is on leave today?", query: "Who is on leave today?" },
      { icon: CalendarDays, label: "How much time did I track this week?", query: "How much time did I track this week?" },
      { icon: Sun, label: "What needs my attention today?", query: "What needs my attention today?" },
    ],
    onSelect: () => {},
  },
};

export const Disabled: Story = {
  args: { ...Default.args, disabled: true },
};
