import type { Meta, StoryObj } from "@storybook/react";
import PayrollStatusChip from "./PayrollStatusChip";

const meta: Meta<typeof PayrollStatusChip> = {
  title: "Payroll/PayrollStatusChip",
  component: PayrollStatusChip,
};

export default meta;
type Story = StoryObj<typeof PayrollStatusChip>;

export const Draft: Story = { args: { status: "draft" } };
export const Finalised: Story = { args: { status: "finalised" } };
export const Paid: Story = { args: { status: "paid" } };
export const Issued: Story = { args: { status: "issued" } };
export const Pending: Story = { args: { status: "pending" } };
export const Recorded: Story = { args: { status: "recorded" } };
export const Recovered: Story = { args: { status: "recovered" } };
export const Cancelled: Story = { args: { status: "cancelled" } };
export const Active: Story = { args: { status: "active" } };
export const Inactive: Story = { args: { status: "inactive" } };
