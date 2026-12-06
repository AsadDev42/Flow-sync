import type { Meta, StoryObj } from "@storybook/react";
import PlanEditDialog from "./PlanEditDialog";
import { samplePlans } from "./samplePlans";

const meta: Meta<typeof PlanEditDialog> = {
  title: "Billing/PlanEditDialog",
  component: PlanEditDialog,
};

export default meta;
type Story = StoryObj<typeof PlanEditDialog>;

export const EditGrowth: Story = {
  args: { open: true, onOpenChange: () => {}, plan: samplePlans[1], onSave: async () => {} },
};

export const EditUnlimitedEnterprise: Story = {
  args: { open: true, onOpenChange: () => {}, plan: samplePlans[2], onSave: async () => {} },
};
