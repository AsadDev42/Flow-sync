import type { Meta, StoryObj } from "@storybook/react";
import UsageMeter from "./UsageMeter";

const meta: Meta<typeof UsageMeter> = {
  title: "Billing/UsageMeter",
  component: UsageMeter,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 420 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof UsageMeter>;

export const WithinLimit: Story = { args: { label: "Members", used: 6, limit: 20 } };
export const Unlimited: Story = { args: { label: "Projects", used: 34, limit: null } };
export const Exceeded: Story = { args: { label: "Members", used: 24, limit: 20 } };
export const Storage: Story = {
  args: { label: "Storage", used: 42.5, limit: 100, formatUsed: (n) => `${n} GB` },
};
