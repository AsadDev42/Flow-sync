import type { Meta, StoryObj } from "@storybook/react";
import AiMessageBubble from "./AiMessageBubble";

const meta: Meta<typeof AiMessageBubble> = {
  title: "AI/AiMessageBubble",
  component: AiMessageBubble,
};

export default meta;
type Story = StoryObj<typeof AiMessageBubble>;

export const UserMessage: Story = {
  args: { role: "user", content: "Show overdue tasks" },
};

export const AssistantFromData: Story = {
  args: {
    role: "assistant",
    source: "local-data",
    content: "Overdue tasks (2):\n• Fix login redirect (Website Redesign) — due Mon 5 Jan [In Progress]\n• Send invoice to Acme — due Tue 6 Jan [To Do]",
  },
};

export const AssistantFromModel: Story = {
  args: {
    role: "assistant",
    source: "model",
    content: "Based on the workspace data, two tasks are overdue and one project is past its due date.",
  },
};
