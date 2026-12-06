import type { Meta, StoryObj } from "@storybook/react";
import SopEditorDialog from "./SopEditorDialog";
import type { SopDocument } from "@/lib/database.types";

const existing = {
  id: "sop1",
  workspace_id: "ws1",
  title: "Employee Onboarding Checklist",
  category: "Onboarding Documents",
  content: "## First day\n1. Collect signed documents\n2. Set up accounts",
  created_by: "u1",
  version: 2,
} as SopDocument;

const meta: Meta<typeof SopEditorDialog> = {
  title: "SOPs/SopEditorDialog",
  component: SopEditorDialog,
  args: {
    open: true,
    onOpenChange: () => undefined,
    categories: ["Onboarding Documents", "Engineering"],
    onSave: () => undefined,
  },
};

export default meta;
type Story = StoryObj<typeof SopEditorDialog>;

export const Create: Story = { args: { doc: null } };
export const Edit: Story = { args: { doc: existing } };
