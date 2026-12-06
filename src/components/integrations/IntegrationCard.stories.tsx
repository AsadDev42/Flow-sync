import type { Meta, StoryObj } from "@storybook/react";
import IntegrationCard from "./IntegrationCard";
import { catalogueById } from "@/lib/integrations";
import type { IntegrationRecord } from "@/lib/database.types";

const noop = () => {};

const githubDef = catalogueById("github")!;
const slackDef = catalogueById("slack")!;
const stripeDef = catalogueById("stripe")!;
const zoomDef = catalogueById("zoom")!;
const resendDef = catalogueById("resend")!;

function record(partial: Partial<IntegrationRecord>): IntegrationRecord {
  return {
    id: "rec1",
    workspace_id: "ws1",
    name: "Integration",
    provider: "github",
    created_at: "2026-12-01T09:00:00.000Z",
    ...partial,
  } as IntegrationRecord;
}

const meta: Meta<typeof IntegrationCard> = {
  title: "Integrations/IntegrationCard",
  component: IntegrationCard,
  args: { onConnect: noop, onVerify: noop, onEdit: noop, onDisconnect: noop },
};

export default meta;
type Story = StoryObj<typeof IntegrationCard>;

export const NotConnected: Story = {
  args: { def: githubDef, record: null },
};

export const RequiresLiveBackend: Story = {
  args: { def: slackDef, record: null },
};

export const ComingSoon: Story = {
  args: { def: stripeDef, record: null },
};

export const Configured: Story = {
  args: {
    def: zoomDef,
    record: record({
      provider: "zoom",
      name: "Zoom",
      status: "configured",
      config: { account_id: "acct_123", client_id: "client_abc", client_secret: "supersecretvalue" },
    }),
  },
};

export const Verified: Story = {
  args: {
    def: githubDef,
    record: record({
      provider: "github",
      name: "GitHub",
      status: "verified",
      config: {
        access_token: "ghp_1234567890abcdef",
        verification: {
          status: "verified",
          checked_at: "2026-12-05T14:30:00.000Z",
          detail: "GitHub accepted the token (account: asad).",
        },
      },
    }),
  },
};

export const CheckFailed: Story = {
  args: {
    def: resendDef,
    record: record({
      provider: "resend",
      name: "Resend",
      status: "error",
      config: {
        api_key: "re_1234567890abcdef",
        from_email: "hello@example.com",
        from_name: "Flow-sync",
        verification: {
          status: "failed",
          checked_at: "2026-12-05T14:30:00.000Z",
          detail: "Resend rejected the API key (HTTP 401).",
        },
      },
    }),
  },
};
