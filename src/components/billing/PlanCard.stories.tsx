import type { Meta, StoryObj } from "@storybook/react";
import PlanCard from "./PlanCard";
import { samplePlans } from "./samplePlans";

const meta: Meta<typeof PlanCard> = {
  title: "Billing/PlanCard",
  component: PlanCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof PlanCard>;

export const Monthly: Story = {
  args: { plan: samplePlans[0], cycle: "monthly", actionLabel: "Change to Starter", onSelect: () => {} },
};

export const HighlightedAnnual: Story = {
  args: { plan: samplePlans[1], cycle: "annual", actionLabel: "Upgrade to Growth", onSelect: () => {} },
};

export const CurrentPlan: Story = {
  args: { plan: samplePlans[1], cycle: "annual", current: true },
};

export const ReadOnlyMemberView: Story = {
  args: { plan: samplePlans[2], cycle: "monthly" },
};

export const WithEdit: Story = {
  args: { plan: samplePlans[0], cycle: "monthly", actionLabel: "Change to Starter", onSelect: () => {}, onEdit: () => {} },
};
