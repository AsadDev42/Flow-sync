import type { Meta, StoryObj } from "@storybook/react";
import InvoiceView from "./InvoiceView";
import type { BillingInvoice } from "@/lib/billing";

const sample: BillingInvoice = {
  id: "inv-1",
  workspace_id: "ws-1",
  number: "FS-2026-0001",
  subscription_id: "sub-1",
  plan_id: "plan-growth",
  plan_name: "Growth",
  description: "Growth plan — annual billing, 6 seats",
  seats: 6,
  billing_cycle: "annual",
  unit_price: 20,
  amount: 1440,
  currency: "USD",
  status: "demo_not_charged",
  provider: "demo",
  issued_at: "2026-12-01T09:00:00.000Z",
  period_start: "2026-12-01",
  period_end: "2027-11-30",
  created_at: "2026-12-01T09:00:00.000Z",
};

const meta: Meta<typeof InvoiceView> = {
  title: "Billing/InvoiceView",
  component: InvoiceView,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof InvoiceView>;

export const AnnualDemoInvoice: Story = {
  args: { invoice: sample, workspaceName: "Pixel2Tech" },
};

export const MonthlyDemoInvoice: Story = {
  args: {
    invoice: {
      ...sample,
      id: "inv-2",
      number: "FS-2026-0002",
      description: "Starter plan — monthly billing, 3 seats",
      plan_id: "plan-starter",
      plan_name: "Starter",
      seats: 3,
      billing_cycle: "monthly",
      unit_price: 12,
      amount: 36,
      period_start: "2026-12-01",
      period_end: "2026-12-31",
    },
    workspaceName: "Pixel2Tech",
  },
};
