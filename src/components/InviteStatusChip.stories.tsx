import type { Meta, StoryObj } from "@storybook/react";
import InviteStatusChip from "./InviteStatusChip";

const meta: Meta<typeof InviteStatusChip> = {
  title: "Team/InviteStatusChip",
  component: InviteStatusChip,
};

export default meta;
type Story = StoryObj<typeof InviteStatusChip>;

export const Pending: Story = { args: { status: "Pending" } };
export const Accepted: Story = { args: { status: "Accepted" } };
export const Declined: Story = { args: { status: "Declined" } };
export const Revoked: Story = { args: { status: "Revoked" } };
