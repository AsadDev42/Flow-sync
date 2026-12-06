import type { Meta, StoryObj } from "@storybook/react";
import ChangePlanDialog from "./ChangePlanDialog";
import { samplePlans } from "./samplePlans";

const meta: Meta<typeof ChangePlanDialog> = {
  title: "Billing/ChangePlanDialog",
  component: ChangePlanDialog,
};

export default meta;
type Story = StoryObj<typeof ChangePlanDialog>;

export const UpgradeAnnual: Story = {
  args: {
    open: true,
    onOpenChange: () => {},
    fromPlan: samplePlans[0],
    toPlan: samplePlans[1],
    cycle: "annual",
    seats: 6,
    usage: { members: 4, projects: 2, storage_bytes: 3 * 1024 ** 3 },
    onConfirm: () => {},
  },
};

export const DowngradeOverLimit: Story = {
  args: {
    open: true,
    onOpenChange: () => {},
    fromPlan: samplePlans[1],
    toPlan: samplePlans[0],
    cycle: "monthly",
    seats: 6,
    usage: { members: 9, projects: 7, storage_bytes: 14 * 1024 ** 3 },
    onConfirm: () => {},
  },
};

export const Confirming: Story = {
  args: {
    open: true,
    onOpenChange: () => {},
    fromPlan: samplePlans[0],
    toPlan: samplePlans[2],
    cycle: "monthly",
    seats: 3,
    usage: { members: 3, projects: 1, storage_bytes: 1 * 1024 ** 3 },
    onConfirm: () => {},
    confirming: true,
  },
};
