import type { Meta, StoryObj } from "@storybook/react";
import LeaveBalanceCard from "./LeaveBalanceCard";
import type { LeaveBalanceSummary } from "@/lib/database.types";

const annual: LeaveBalanceSummary = {
  leave_type_id: "lt-annual",
  type_name: "Annual Leave",
  paid: true,
  entitlement: 25,
  carry_over: 3,
  adjustment: 0,
  used: 9,
  pending: 0,
  remaining: 19,
  year: 2026,
};

const meta: Meta<typeof LeaveBalanceCard> = {
  title: "Leave/LeaveBalanceCard",
  component: LeaveBalanceCard,
};

export default meta;
type Story = StoryObj<typeof LeaveBalanceCard>;

export const Normal: Story = {
  args: { summary: annual, colorKey: "primary" },
};

export const LowRemaining: Story = {
  args: {
    summary: { ...annual, used: 24, remaining: 4 },
    colorKey: "warning",
  },
};

export const NoCapUnpaid: Story = {
  args: {
    summary: {
      leave_type_id: "lt-unpaid",
      type_name: "Unpaid Leave",
      paid: false,
      entitlement: null,
      carry_over: 0,
      adjustment: 0,
      used: 2,
      pending: 0,
      remaining: null,
      year: 2026,
    },
    colorKey: "secondary",
  },
};

export const WithPending: Story = {
  args: {
    summary: { ...annual, used: 6, pending: 5, remaining: 22 },
    colorKey: "tertiary",
  },
};

export const WithAdjustment: Story = {
  args: {
    summary: { ...annual, adjustment: 2, remaining: 21 },
    colorKey: "success",
  },
};
