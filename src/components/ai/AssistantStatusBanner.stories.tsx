import type { Meta, StoryObj } from "@storybook/react";
import AssistantStatusBanner from "./AssistantStatusBanner";

const meta: Meta<typeof AssistantStatusBanner> = {
  title: "AI/AssistantStatusBanner",
  component: AssistantStatusBanner,
};

export default meta;
type Story = StoryObj<typeof AssistantStatusBanner>;

export const LocalDemo: Story = { args: { mode: "local-demo" } };
export const ModelConnected: Story = { args: { mode: "model" } };
