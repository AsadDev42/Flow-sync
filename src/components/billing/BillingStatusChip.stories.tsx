import type { Meta, StoryObj } from "@storybook/react";
import BillingStatusChip from "./BillingStatusChip";

const meta: Meta<typeof BillingStatusChip> = {
  title: "Billing/BillingStatusChip",
  component: BillingStatusChip,
};

export default meta;
type Story = StoryObj<typeof BillingStatusChip>;

export const DemoNotCharged: Story = { args: { status: "demo_not_charged" } };
export const Active: Story = { args: { status: "active" } };
export const Cancelled: Story = { args: { status: "cancelled" } };
