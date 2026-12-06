import type { Meta, StoryObj } from "@storybook/react";
import SopContentView from "./SopContentView";

const meta: Meta<typeof SopContentView> = {
  title: "SOPs/SopContentView",
  component: SopContentView,
  decorators: [
    (Story) => (
      <div className="max-w-3xl mx-auto p-6">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof SopContentView>;

export const MixedContent: Story = {
  args: {
    content: [
      "# Getting started",
      "Every new project begins with a short kickoff so scope, owners and deadlines are clear before work starts.",
      "## Before the kickoff",
      "- Confirm the client brief is complete",
      "- Book the meeting room and send invites",
      "- Prepare the project board",
      "## Running the kickoff",
      "1. Introduce the team and the project goals",
      "2. Walk through the scope and deliverables",
      "3. Agree milestones and the review cadence",
      "4. Record decisions and share the notes",
    ].join("\n"),
  },
};

export const StepsOnly: Story = {
  args: {
    content: [
      "1. Open the payroll run for the month",
      "2. Review every pay profile for changes",
      "3. Finalise the run to generate payslips",
      "4. Mark each item paid once the transfer clears",
    ].join("\n"),
  },
};

export const Empty: Story = { args: { content: "" } };
