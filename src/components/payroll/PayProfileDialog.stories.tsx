import type { Meta, StoryObj } from "@storybook/react";
import PayProfileDialog from "./PayProfileDialog";
import type { PayProfile } from "@/lib/database.types";

const existing: PayProfile = {
  id: "prof-1",
  workspace_id: "ws-1",
  user_id: "usr-1",
  user_name: "Ayesha Khan",
  user_email: "ayesha@example.com",
  basic_salary: 200000,
  currency: "PKR",
  pay_schedule: "Monthly",
  employment_type: "full-time",
  joining_date: "2024-03-01",
  status: "active",
  bank_name: "Meezan Bank",
  bank_account_title: "Ayesha Khan",
  bank_account_number: "PK36MEZN0001234567890123",
};

const meta: Meta<typeof PayProfileDialog> = {
  title: "Payroll/PayProfileDialog",
  component: PayProfileDialog,
};

export default meta;
type Story = StoryObj<typeof PayProfileDialog>;

export const NewProfile: Story = {
  args: {
    open: true,
    onOpenChange: () => undefined,
    workspaceId: "ws-1",
    member: { id: "usr-2", name: "Bilal Ahmed", email: "bilal@example.com" },
    profile: null,
    copySources: [existing],
    onSaved: () => undefined,
  },
};

export const EditProfile: Story = {
  args: {
    open: true,
    onOpenChange: () => undefined,
    workspaceId: "ws-1",
    member: { id: "usr-1", name: "Ayesha Khan", email: "ayesha@example.com" },
    profile: existing,
    copySources: [],
    onSaved: () => undefined,
  },
};
