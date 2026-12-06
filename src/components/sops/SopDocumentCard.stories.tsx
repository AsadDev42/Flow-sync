import type { Meta, StoryObj } from "@storybook/react";
import SopDocumentCard from "./SopDocumentCard";
import type { SopDocument } from "@/lib/database.types";

const noop = () => {};

const base = {
  id: "sop1",
  workspace_id: "ws1",
  title: "Employee Onboarding Checklist",
  category: "Onboarding Documents",
  content:
    "Welcome to the team. Complete every step in your first week so accounts, hardware and introductions are ready before your first project.",
  created_by: "u1",
  created_at: "2026-11-20T09:00:00.000Z",
  updated_at: "2026-12-05T14:30:00.000Z",
  version: 3,
  version_note: "Added the hardware handover step.",
  profiles: { id: "u1", email: "asad@example.com", name: "Asad Farooq", avatar_url: "" },
} as SopDocument;

const meta: Meta<typeof SopDocumentCard> = {
  title: "SOPs/SopDocumentCard",
  component: SopDocumentCard,
  args: { canEdit: true, onOpen: noop, onEdit: noop, onShare: noop, onDelete: noop },
};

export default meta;
type Story = StoryObj<typeof SopDocumentCard>;

export const Default: Story = { args: { doc: base } };

export const NoAuthor: Story = {
  args: { doc: { ...base, id: "sop2", profiles: undefined, version: undefined } as SopDocument },
};

export const LongTitleAndExcerpt: Story = {
  args: {
    doc: {
      ...base,
      id: "sop3",
      title:
        "Complete Guide to Handling Customer Escalations, Refund Requests and Service Recovery Across Every Support Channel",
      category: "Company SOPs",
      content:
        "This procedure explains, in full detail, how every support agent should acknowledge, triage, investigate, resolve and document a customer escalation from the moment it is raised until the final follow-up message has been sent and the case is formally closed in the helpdesk.",
    } as SopDocument,
  },
};

export const ReadOnly: Story = { args: { doc: base, canEdit: false } };
