/**
 * Phase 4j — Integrations catalogue + pure helpers.
 *
 * This module is deliberately honest about what can actually be connected:
 *  - OAuth integrations (Slack, Google Calendar, Google Drive) need the live
 *    Firebase backend to run the OAuth flow and to act server-side, so in
 *    demo mode they are `requires_live_backend` and cannot be connected.
 *  - API-key integrations that can be checked from the browser (GitHub,
 *    Resend) are `connectable` and support a real verification call.
 *  - Stripe is the payment provider for Billing. It activates with the live
 *    backend (Firebase) and Stripe keys — until then, plan changes are
 *    recorded in demo mode on the Billing page and no payment is taken.
 *    It stays `coming_soon` here.
 *
 * No GoHighLevel: that integration was removed entirely in Phase 2 and is
 * not coming back.
 */

export type IntegrationStatus = 'not_connected' | 'configured' | 'verified' | 'error';
export type IntegrationAuthType = 'oauth' | 'apikey' | 'webhook' | 'none';
export type IntegrationAvailability = 'connectable' | 'requires_live_backend' | 'coming_soon';
export type VerifyKind = 'github' | 'resend' | 'webhook_post' | 'none';

export interface IntegrationFieldDef {
  key: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
  required?: boolean;
  help?: string;
}

export interface IntegrationDef {
  id: string;
  name: string;
  description: string;
  category: string;
  authType: IntegrationAuthType;
  availability: IntegrationAvailability;
  verifyKind: VerifyKind;
  fields: IntegrationFieldDef[];
  unavailableNote?: string;
}

export const INTEGRATION_CATALOGUE: IntegrationDef[] = [
  {
    id: 'slack',
    name: 'Slack',
    description: 'Notifications bridge: Flow-sync events (task updates, mentions, leave decisions) are posted to a Slack channel.',
    category: 'Communication',
    authType: 'oauth',
    availability: 'requires_live_backend',
    verifyKind: 'none',
    fields: [],
    unavailableNote: 'Slack uses OAuth and posts notifications from the server. OAuth needs the live (Firebase) backend, so Slack cannot be connected in demo mode.',
  },
  {
    id: 'google_calendar',
    name: 'Google Calendar',
    description: 'Two-way sync between Flow-sync calendar events and Google Calendar.',
    category: 'Calendar',
    authType: 'oauth',
    availability: 'requires_live_backend',
    verifyKind: 'none',
    fields: [],
    unavailableNote: 'Two-way sync needs Google OAuth on the live backend, so Google Calendar cannot be connected in demo mode.',
  },
  {
    id: 'google_drive',
    name: 'Google Drive',
    description: 'Attach files from Google Drive to tasks, projects and SOPs.',
    category: 'Storage',
    authType: 'oauth',
    availability: 'requires_live_backend',
    verifyKind: 'none',
    fields: [],
    unavailableNote: 'The file picker needs Google OAuth on the live backend, so Google Drive cannot be connected in demo mode.',
  },
  {
    id: 'github',
    name: 'GitHub',
    description: 'Link repositories to projects and surface pull request and issue activity alongside your work.',
    category: 'Development',
    authType: 'apikey',
    availability: 'connectable',
    verifyKind: 'github',
    fields: [
      {
        key: 'access_token',
        label: 'Personal access token',
        secret: true,
        required: true,
        help: 'Fine-grained or classic token. Checked against api.github.com when you connect.',
      },
    ],
  },
  {
    id: 'zoom',
    name: 'Zoom',
    description: 'Create Zoom meetings from calendar events and link recordings back to the workspace.',
    category: 'Video',
    authType: 'apikey',
    availability: 'connectable',
    verifyKind: 'none',
    fields: [
      { key: 'account_id', label: 'Account ID', required: true, help: 'These are Zoom Server-to-Server OAuth credentials, stored as configuration; Zoom calls run from the live backend, so no check runs in demo mode.' },
      { key: 'client_id', label: 'Client ID', required: true, help: 'These are Zoom Server-to-Server OAuth credentials, stored as configuration; Zoom calls run from the live backend, so no check runs in demo mode.' },
      { key: 'client_secret', label: 'Client secret', secret: true, required: true, help: 'These are Zoom Server-to-Server OAuth credentials, stored as configuration; Zoom calls run from the live backend, so no check runs in demo mode.' },
    ],
  },
  {
    id: 'resend',
    name: 'Resend',
    description: 'Records the workspace\'s email-sending configuration. Actual sending runs server-side (a Cloud Function holding the Resend secret) in live mode — in demo mode invites still use copy-links.',
    category: 'Email',
    authType: 'apikey',
    availability: 'connectable',
    verifyKind: 'resend',
    fields: [
      { key: 'api_key', label: 'API key', secret: true, required: true, help: 'Resend API key (starts with re_). Checked against api.resend.com when you verify.' },
      { key: 'from_email', label: 'From email', required: true, help: 'The sender address workspace emails are sent from in live mode.' },
      { key: 'from_name', label: 'From name', required: false, help: 'Display name shown next to the sender address.' },
    ],
  },
  {
    id: 'stripe',
    name: 'Stripe',
    description: 'Payments and subscriptions for workspace billing.',
    category: 'Billing',
    authType: 'none',
    availability: 'coming_soon',
    verifyKind: 'none',
    fields: [],
    unavailableNote: 'Stripe is the payment provider for Billing. It activates with the live backend (Firebase) and Stripe keys — until then, plan changes are recorded in demo mode on the Billing page and no payment is taken.',
  },
];

export function catalogueById(id: string): IntegrationDef | undefined {
  return INTEGRATION_CATALOGUE.find((def) => def.id === id);
}

export interface VerificationState {
  status: 'verified' | 'failed' | 'inconclusive' | 'not_run';
  checked_at?: string;
  detail?: string;
}

/**
 * Maps a stored integration row to the status the UI should show.
 * Legacy rows written by the pre-4j fake UI used status 'active' even though
 * nothing was ever verified — those surface as 'configured', never 'verified'.
 */
export function effectiveStatus(
  record: { status?: string; config?: any } | null | undefined,
): IntegrationStatus {
  if (!record) return 'not_connected';
  switch (record.status) {
    case 'verified': return 'verified';
    case 'error': return 'error';
    case 'configured': return 'configured';
    case 'active': return 'configured';
    default: return 'configured';
  }
}

/** Masks a secret for display: never returns the full value. */
export function maskSecret(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '••••';
  if (value.length <= 8) return `${value.slice(0, 2)}••••`;
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}

export type VerificationOutcome = 'verified' | 'failed' | 'inconclusive';

/**
 * Runs the connection check for an integration. Uses global fetch and NEVER
 * throws: network/CORS failures are reported as 'inconclusive', because a
 * browser that cannot reach an API does not prove the credentials are wrong.
 */
export async function runVerification(
  def: IntegrationDef,
  config: Record<string, any>,
): Promise<{ outcome: VerificationOutcome; detail: string }> {
  try {
    switch (def.verifyKind) {
      case 'github': {
        let res: Response;
        try {
          res = await fetch('https://api.github.com/user', {
            headers: {
              Authorization: `Bearer ${config.access_token ?? ''}`,
              Accept: 'application/vnd.github+json',
            },
          });
        } catch {
          return { outcome: 'inconclusive', detail: 'The check could not reach GitHub from the browser (network or CORS), so the token could not be verified.' };
        }
        if (res.ok) {
          let login: string | undefined;
          try { login = (await res.json())?.login; } catch { /* body is best-effort */ }
          return { outcome: 'verified', detail: login ? `GitHub accepted the token (account: ${login}).` : 'GitHub accepted the token.' };
        }
        if (res.status === 401 || res.status === 403) {
          return { outcome: 'failed', detail: `GitHub rejected the token (HTTP ${res.status}).` };
        }
        return { outcome: 'failed', detail: `GitHub check failed (HTTP ${res.status}).` };
      }
      case 'resend': {
        let res: Response;
        try {
          res = await fetch('https://api.resend.com/domains', {
            headers: { Authorization: `Bearer ${config.api_key ?? ''}` },
          });
        } catch {
          return { outcome: 'inconclusive', detail: 'Resend\'s API may not be reachable from a browser, so the key could not be checked here.' };
        }
        if (res.ok) return { outcome: 'verified', detail: 'Resend accepted the API key.' };
        if (res.status === 401 || res.status === 403) {
          return { outcome: 'failed', detail: `Resend rejected the API key (HTTP ${res.status}).` };
        }
        return { outcome: 'failed', detail: `Resend check failed (HTTP ${res.status}).` };
      }
      case 'webhook_post': {
        let res: Response;
        try {
          res = await fetch(String(config.url ?? ''), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'flowsync.test',
              message: 'Test event from Flow-sync',
              sent_at: new Date().toISOString(),
            }),
          });
        } catch {
          return { outcome: 'inconclusive', detail: 'The endpoint could not be reached from the browser (CORS or network), which does not prove the URL is wrong.' };
        }
        if (res.ok) return { outcome: 'verified', detail: 'The endpoint accepted the test event.' };
        return { outcome: 'failed', detail: `The endpoint responded with HTTP ${res.status} to the test event.` };
      }
      case 'none':
      default:
        return { outcome: 'inconclusive', detail: 'No connection check is defined for this integration.' };
    }
  } catch {
    return { outcome: 'inconclusive', detail: 'The connection check could not be completed.' };
  }
}

/** Crypto-random secret: prefix + `randomChars` hex characters. */
export function generateSecret(prefix: string, randomChars = 32): string {
  const byteCount = Math.ceil(randomChars / 2);
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return prefix + hex.slice(0, randomChars);
}

/** SHA-256 hex digest of a secret, via WebCrypto. Only hashes are stored. */
export async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const WEBHOOK_EVENTS: Array<{ id: string; label: string }> = [
  { id: 'task.created', label: 'Task created' },
  { id: 'task.completed', label: 'Task completed' },
  { id: 'message.sent', label: 'Message sent' },
  { id: 'leave.requested', label: 'Leave requested' },
  { id: 'leave.approved', label: 'Leave approved' },
  { id: 'payroll.finalised', label: 'Payroll finalised' },
  { id: 'sop.published', label: 'SOP published' },
];
